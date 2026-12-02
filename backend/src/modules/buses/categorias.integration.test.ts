import assert from "node:assert/strict";
import { before, after, describe, it } from "node:test";
import { randomUUID, randomBytes, createHash } from "node:crypto";
import express from "express";
import { Pool } from "pg";
import type { Server } from "node:http";
import type { AddressInfo } from "node:net";

describe("CDCA-27: API y persistencia de categorías", { skip: process.env.RUTAEC_TEST_CATEGORIAS !== "1" }, () => {
  let pool: Pool, server: Server, base: string;
  const coops = [randomUUID(), randomUUID()];
  const users = [randomUUID(), randomUUID(), randomUUID(), randomUUID()];
  const tokens = users.map(() => randomBytes(32).toString("hex"));
  const origin = "http://localhost:5173";
  const payload = { nombre: "Ejecutivo", color: "#123456", condiciones: "QA", activa: true };
  async function api(path = "", method = "GET", body?: unknown, user = 0, from = origin) {
    return fetch(base + "/categorias" + path, { method, headers: { Cookie: "rutaec_sesion=" + tokens[user], Origin: from, ...(body ? {"Content-Type":"application/json"} : {}) }, ...(body ? {body:JSON.stringify(body)} : {}) });
  }
  async function create(user = 0) {
    const r = await api("", "POST", payload, user);
    assert.equal(r.status, 201);
    return (await r.json()).datos;
  }
  before(async () => {
    const url = new URL(process.env.DATABASE_URL || "");
    assert.match(url.pathname, /_cdca27_pruebas$/);
    assert.ok(["localhost","127.0.0.1"].includes(url.hostname));
    pool = new Pool({connectionString:url.toString(),max:5});
    await pool.query("INSERT INTO rutaec.roles(codigo,nombre) VALUES('GERENTE','Gerente'),('ADMINISTRADOR','Administrador'),('OFICINISTA','Oficinista') ON CONFLICT DO NOTHING");
    for (let i=0;i<2;i++) {
      await pool.query("INSERT INTO rutaec.cooperativas(id,ruc,razon_social,nombre_comercial,correo,telefono,direccion) VALUES($1,$2,'QA CATEGORIAS','QA Categorias',$3,'0000000000','Aislado')",[coops[i],String(BigInt("0x"+coops[i].replaceAll("-","").slice(0,10))).padStart(13,"0"),"qa-"+coops[i]+"@rutaec.test"]);
    }
    for (let i=0;i<4;i++) {
      await pool.query("INSERT INTO rutaec.usuarios(id,correo,nombres,apellidos,tipo_documento,numero_documento,telefono,password_hash,correo_verificado_en) VALUES($1,$2,'QA Categorias',$3,'OTRO',$4,'0000000000','!sin-acceso',clock_timestamp())",[users[i],"qa-"+users[i]+"@rutaec.test",String(i),users[i]]);
      await pool.query("INSERT INTO rutaec.tokens_acceso(usuario_id,proposito,token_hash,vence_en) VALUES($1,'REFRESH',$2,clock_timestamp()+interval '1 hour')",[users[i],createHash("sha256").update(tokens[i]!).digest("hex")]);
      if(i<2) await pool.query("INSERT INTO rutaec.miembros_cooperativa(cooperativa_id,usuario_id,rol) VALUES($1,$2,'GERENTE')",[coops[i],users[i]]);
      else if(i===3) await pool.query("INSERT INTO rutaec.miembros_cooperativa(cooperativa_id,usuario_id,rol) VALUES($1,$2,\'OFICINISTA\')",[coops[0],users[i]]);
      else await pool.query("INSERT INTO rutaec.roles_globales(usuario_id,rol) VALUES($1,'ADMINISTRADOR')",[users[i]]);
    }
    process.env.FRONTEND_URL=origin;
    const router=(await import("./categorias.routes.js")).default;
    const buses=(await import("./buses.routes.js")).default;
    const app=express(); app.use(express.json()); app.use("/buses",buses); app.use(router); app.use((await import("./planos.routes.js")).default);
    server=await new Promise<Server>(resolve=>{const s=app.listen(0,"127.0.0.1",()=>resolve(s));});
    base="http://127.0.0.1:"+(server.address() as AddressInfo).port;
  });
  after(async()=>{
    if(server) await new Promise<void>(resolve=>server.close(()=>resolve()));
    if(pool) { await pool.end(); const {prisma}=await import("../../lib/prisma.js"); await prisma.$disconnect(); }
    // La base completa es efímera y se elimina con el servicio CI.
  });
  it("inicializa NORMAL/VIP y conserva códigos de flota existentes",async()=>{
    const r=await api(); assert.equal(r.status,200);
    assert.deepEqual((await r.json()).datos.map((x:{codigo:string})=>x.codigo).sort(),["NORMAL","VIP"]);
    const q=await pool.query("SELECT count(*)::int AS n FROM rutaec.asientos_bus a JOIN rutaec.buses b ON b.id=a.bus_id LEFT JOIN rutaec.categorias_asiento c ON c.cooperativa_id=b.cooperativa_id AND c.codigo=a.categoria WHERE c.codigo IS NULL");
    assert.equal(q.rows[0].n,0);
  });
  it("rechaza sesión ausente, administrador y origen ajeno",async()=>{
    assert.equal((await fetch(base+"/categorias")).status,401);
    assert.equal((await api("","GET",undefined,2)).status,403);
    assert.equal((await api("","POST",payload,0,"https://ajeno.invalid")).status,403);
  });
  it("genera códigos concurrentes y aísla cooperativas",async()=>{
    const [a,b]=await Promise.all([create(),create()]);
    assert.notEqual(a.codigo,b.codigo);
    const r=await api("","GET",undefined,1);
    assert.ok(!(await r.json()).datos.some((x:{codigo:string})=>x.codigo===a.codigo));
    assert.equal((await api("/"+a.codigo,"PUT",{...payload,version:a.version},1)).status,404);
  });
  it("valida campos, conserva código y rechaza versión obsoleta",async()=>{
    assert.equal((await api("","POST",{...payload,color:"red"})).status,400);
    const a=await create();
    const r=await api("/"+a.codigo,"PUT",{...payload,codigo:"OTRO",nombre:"Editado",version:a.version});
    assert.equal(r.status,200);
    const b=(await r.json()).datos; assert.equal(b.codigo,a.codigo); assert.equal(b.version,a.version+1);
    assert.equal((await api("/"+a.codigo,"PUT",{...payload,version:a.version})).status,409);
  });
  it("desactiva categoría sin uso y conserva fila",async()=>{
    const a=await create();
    const r=await api("/"+a.codigo,"PUT",{...payload,activa:false,version:a.version});
    assert.equal(r.status,200);
    const q=await pool.query("SELECT activa FROM rutaec.categorias_asiento WHERE cooperativa_id=$1 AND codigo=$2",[coops[0],a.codigo]);
    assert.equal(q.rows[0].activa,false);
  });
  it("rechaza lectura y escritura de oficinista",async()=>{
    assert.equal((await api("","GET",undefined,3)).status,403);
    assert.equal((await api("","POST",payload,3)).status,403);
    assert.equal((await api("/NORMAL","PUT",{...payload,version:1},3)).status,403);
  });
  it("conserva filas históricas al editar el catálogo",async()=>{
    const q=await pool.query("SELECT v.cooperativa_id,a.categoria FROM rutaec.asientos_viaje a JOIN rutaec.viajes v ON v.id=a.viaje_id LIMIT 1");
    assert.ok(q.rowCount);
    const row=q.rows[0];
    const snapshot=async()=> (await pool.query("SELECT to_jsonb(a) AS datos FROM rutaec.asientos_viaje a JOIN rutaec.viajes v ON v.id=a.viaje_id WHERE v.cooperativa_id=$1 ORDER BY a.viaje_id,a.id",[row.cooperativa_id])).rows;
    const compras=async()=> (await pool.query("SELECT to_jsonb(d) AS datos FROM rutaec.detalle_compra d JOIN rutaec.viajes v ON v.id=d.viaje_id WHERE v.cooperativa_id=$1 ORDER BY to_jsonb(d)::text",[row.cooperativa_id])).rows;
    const antes=await snapshot(), detalles=await compras();
    await pool.query("UPDATE rutaec.categorias_asiento SET nombre='Histórico QA',version=version+1 WHERE cooperativa_id=$1 AND codigo=$2",[row.cooperativa_id,row.categoria]);
    assert.deepEqual(await snapshot(),antes);
    assert.deepEqual(await compras(),detalles);
  });
  it("serializa dos ediciones con la misma versión",async()=>{
    const a=await create();
    const respuestas=await Promise.all([api("/"+a.codigo,"PUT",{...payload,nombre:"A",version:a.version}),api("/"+a.codigo,"PUT",{...payload,nombre:"B",version:a.version})]);
    assert.deepEqual(respuestas.map(r=>r.status).sort(),[200,409]);
  });
  it("congela atributos de una reserva real en la base sintética",async()=>{
    const c=await pool.connect();
    try {
      await c.query("BEGIN");
      const {rows:[u]}=await c.query("SELECT id FROM rutaec.usuarios WHERE correo='prueba.datos@rutaec.test'");
      assert.ok(u);
      await c.query("SELECT set_config('app.usuario_id',$1,true)",[u.id]);
      const {rows:[a]}=await c.query("SELECT a.id,a.viaje_id,v.cooperativa_id,t.id AS tarifa FROM rutaec.asientos_viaje a JOIN rutaec.viajes v ON v.id=a.viaje_id JOIN rutaec.tarifas_viaje t ON t.viaje_id=a.viaje_id AND t.categoria=a.categoria WHERE a.categoria='NORMAL' AND a.vendible AND t.origen_orden=2 AND t.destino_orden=3 LIMIT 1");
      assert.ok(a);
      // Publica los datos sintéticos después de instalar los triggers, no modifica viajes publicados.
      const {rows:[seat]}=await c.query("SELECT * FROM rutaec.asientos_viaje WHERE viaje_id=$1 AND id=$2",[a.viaje_id,a.id]);
      assert.ok(seat.categoria_nombre);
      assert.ok(seat.categoria_version);
      const {rows:[p]}=await c.query("INSERT INTO rutaec.pasajeros(comprador_id,nombres,apellidos,fecha_nacimiento,tipo_documento,numero_documento) VALUES($1,'QA','Historial','1990-01-01','OTRO',$2) RETURNING id",[u.id,randomUUID()]);
      const {rows:[r]}=await c.query("SELECT rutaec.reservar_compra($1::uuid,$2::uuid,$3::jsonb)::text AS compra",[u.id,a.viaje_id,JSON.stringify([{pasajero_id:p.id,asiento_id:seat.id,tarifa_id:a.tarifa}])]);
      const read=async()=> (await c.query("SELECT to_jsonb(d) AS datos FROM rutaec.detalle_compra d WHERE compra_id=$1",[r.compra])).rows;
      const before=await read();
      assert.equal(before.length,1);
      assert.equal(before[0].datos.asiento_snapshot.categoria_nombre,seat.categoria_nombre);
      assert.equal(before[0].datos.asiento_snapshot.categoria_version,seat.categoria_version);
      await c.query("UPDATE rutaec.categorias_asiento SET nombre='Nombre posterior QA',color='#abcdef',condiciones='Posteriores',version=version+1 WHERE cooperativa_id=$1 AND codigo='NORMAL'",[a.cooperativa_id]);
      assert.deepEqual(await read(),before);
      const after=await c.query("SELECT * FROM rutaec.asientos_viaje WHERE viaje_id=$1 AND id=$2",[a.viaje_id,seat.id]);
      assert.deepEqual(after.rows[0],seat);
    } finally { await c.query("ROLLBACK"); c.release(); }
  });
  it("rechaza snapshot nuevo con categoría inactiva en viaje borrador",async()=>{
    const c=await pool.connect();
    try {
      await c.query("BEGIN");
      const {rows:[v]}=await c.query("SELECT * FROM rutaec.viajes WHERE estado='PUBLICADO' LIMIT 1");
      assert.ok(v);
      const {rows:[agenda]}=await c.query("INSERT INTO rutaec.agenda_bus(cooperativa_id,bus_id,tipo,inicio,fin) SELECT cooperativa_id,bus_id,'VIAJE',inicio+interval '30 days',fin+interval '30 days' FROM rutaec.agenda_bus WHERE id=$1 RETURNING id",[v.agenda_id]);
      const {rows:[draft]}=await c.query("INSERT INTO rutaec.viajes(cooperativa_id,hoja_ruta_id,frecuencia_id,ruta_id,bus_id,agenda_id,estado,cierre_ventas) VALUES($1,$2,$3,$4,$5,$6,'BORRADOR',$7)",[v.cooperativa_id,v.hoja_ruta_id,v.frecuencia_id,v.ruta_id,v.bus_id,agenda.id,new Date(Date.now()+86400000*29)]).then(async()=>c.query("SELECT id FROM rutaec.viajes WHERE agenda_id=$1",[agenda.id]));
      assert.ok(draft);
      await c.query("INSERT INTO rutaec.categorias_asiento(cooperativa_id,codigo,nombre,color,activa) VALUES($1,'QA_INACTIVA','QA inactiva','#123456',false)",[v.cooperativa_id]);
      const insert=(codigo:string)=>c.query("INSERT INTO rutaec.asientos_viaje(viaje_id,numero,piso,fila,columna,categoria) VALUES($1,'QA1',1,1,1,$2) RETURNING categoria_nombre",[draft.id,codigo]);
      await c.query("SAVEPOINT negativa");
      await assert.rejects(insert("QA_INACTIVA"),(e:unknown)=>{const err=e as {code:string;message:string};return err.code==="23514" && /inactiva/.test(err.message);});
      await c.query("ROLLBACK TO SAVEPOINT negativa");
      assert.equal((await c.query("SELECT count(*)::int AS n FROM rutaec.asientos_viaje WHERE viaje_id=$1",[draft.id])).rows[0].n,0);
      const positive=await insert("NORMAL");
      assert.ok(positive.rows[0].categoria_nombre);
    } finally { await c.query("ROLLBACK"); c.release(); }
  });
  it("guarda distribución completa por HTTP y rechaza categorías inválidas sin alterar el plano",async()=>{
    const {rows:[grupo]}=await pool.query("SELECT id,cooperativa_id FROM rutaec.grupos_buses LIMIT 1");
    assert.ok(grupo);
    await pool.query("UPDATE rutaec.miembros_cooperativa SET cooperativa_id=$1 WHERE usuario_id=$2",[grupo.cooperativa_id,users[0]]);
    const {rows:[bus]}=await pool.query("INSERT INTO rutaec.buses(cooperativa_id,grupo_id,placa,numero_unidad,color,marca_chasis,marca_carroceria,pisos,capacidad) VALUES($1,$2,'QAZ-9876','9876','Blanco','QA','QA',1,2) RETURNING id",[grupo.cooperativa_id,grupo.id]);
    const cat=await create();
    const url=base+"/buses/"+bus.id+"/asientos";
    const seats=[1,2].map(n=>({numero:String(n),piso:1,fila:1,columna:n,categoria:cat.codigo,preferencial:false,accesible:false,activo:true}));
    const put=(asientos:unknown,user=0)=>fetch(url,{method:"PUT",headers:{Cookie:"rutaec_sesion="+tokens[user],Origin:origin,"Content-Type":"application/json"},body:JSON.stringify({asientos})});
    assert.equal((await put(seats)).status,200);
    const read=async()=> (await pool.query("SELECT * FROM rutaec.asientos_bus WHERE bus_id=$1 ORDER BY numero",[bus.id])).rows;
    const before=await read(); assert.equal(before.length,2);
    assert.ok(before.every(a=>a.categoria===cat.codigo));
    const inactive=await create();
    assert.equal((await api("/"+inactive.codigo,"PUT",{...payload,activa:false,version:inactive.version})).status,200);
    assert.equal((await put(seats.map(a=>({...a,categoria:inactive.codigo})))).status,409);
    assert.equal((await put(seats,1)).status,404);
    assert.equal((await put(seats,3)).status,403);
    assert.deepEqual(await read(),before);
    await pool.query("UPDATE rutaec.miembros_cooperativa SET cooperativa_id=$1 WHERE usuario_id=$2",[coops[0],users[0]]);
  });
  it("serializa asignación y desactivación de la misma categoría",async()=>{
    const {rows:[a]}=await pool.query("SELECT a.id,b.cooperativa_id,a.categoria FROM rutaec.asientos_bus a JOIN rutaec.buses b ON b.id=a.bus_id LIMIT 1");
    assert.ok(a);
    await pool.query("UPDATE rutaec.miembros_cooperativa SET cooperativa_id=$1 WHERE usuario_id=$2",[a.cooperativa_id,users[0]]);
    const nueva=await create();
    const asignacion=pool.query("UPDATE rutaec.asientos_bus SET categoria=$1 WHERE id=$2",[nueva.codigo,a.id]).then(()=>true,e=>{assert.equal(e.code,"23514");return false;});
    const desactivar=api("/"+nueva.codigo,"PUT",{...payload,activa:false,version:nueva.version});
    const [asignada,res]=await Promise.all([asignacion,desactivar]);
    assert.equal(res.status,asignada?409:200);
    const {rows:[estado]}=await pool.query("SELECT c.activa,a.categoria FROM rutaec.categorias_asiento c CROSS JOIN rutaec.asientos_bus a WHERE c.cooperativa_id=$1 AND c.codigo=$2 AND a.id=$3",[a.cooperativa_id,nueva.codigo,a.id]);
    assert.ok(estado.activa || estado.categoria!==nueva.codigo);
    if(asignada) await pool.query("UPDATE rutaec.asientos_bus SET categoria=$1 WHERE id=$2",[a.categoria,a.id]);
  });
  it("rechaza desactivar una categoría usada por la flota existente",async()=>{
    const q=await pool.query("SELECT b.cooperativa_id,a.categoria FROM rutaec.asientos_bus a JOIN rutaec.buses b ON b.id=a.bus_id LIMIT 1");
    assert.ok(q.rowCount,"Faltan asientos sintéticos de regresión");
    const row=q.rows[0];
    await pool.query("UPDATE rutaec.miembros_cooperativa SET cooperativa_id=$1 WHERE usuario_id=$2",[row.cooperativa_id,users[0]]);
    const r=await api(); assert.equal(r.status,200);
    const a=(await r.json()).datos.find((x:{codigo:string})=>x.codigo===row.categoria);
    assert.ok(a);
    assert.equal((await api("/"+a.codigo,"PUT",{...a,activa:false})).status,409);
  });

  it("CDCA-28: plano HTTP versionado, permisos, geometría y concurrencia",async()=>{
    const {rows:[grupo]}=await pool.query("SELECT id,cooperativa_id FROM rutaec.grupos_buses LIMIT 1");
    assert.ok(grupo);
    await pool.query("UPDATE rutaec.miembros_cooperativa SET cooperativa_id=$1 WHERE usuario_id=$2",[grupo.cooperativa_id,users[0]]);
    const {rows:[bus]}=await pool.query("INSERT INTO rutaec.buses(cooperativa_id,grupo_id,placa,numero_unidad,color,marca_chasis,marca_carroceria,pisos,capacidad) VALUES($1,$2,'QAP-2828','2828','Blanco','QA','QA',2,4) RETURNING id",[grupo.cooperativa_id,grupo.id]);
    const cat=await create();
    const asientos=[1,2].flatMap(piso=>[1,2].map(columna=>({numero:String((piso-1)*2+columna+10),piso,fila:1,columna,categoria:cat.codigo,preferencial:false,accesible:columna===1,activo:true})));
    const configuraciones=[1,2].map(piso=>({piso,filas:2,columnas:5,pasillo:3,espacios:[{fila:2,columna:4,tipo:piso===1?"ESCALERA":"BANO"}]}));
    const url=base+"/buses/"+bus.id+"/plano";
    const req=(method="GET",body?:unknown,user=0,from=origin)=>fetch(url,{method,headers:{Cookie:"rutaec_sesion="+tokens[user],Origin:from,...(body?{"Content-Type":"application/json"}:{})},...(body?{body:JSON.stringify(body)}:{})});
    const body={version:0,asientos,configuraciones};
    assert.equal((await req("GET",undefined,1)).status,404);
    assert.equal((await req("PUT",body,3)).status,403);
    assert.equal((await req("PUT",body,0,"https://ajeno.invalid")).status,403);
    assert.equal((await req("PUT",{...body,asientos:asientos.map(a=>({...a,columna:3}))})).status,400);
    const inactive=await create();
    assert.equal((await api("/"+inactive.codigo,"PUT",{...payload,activa:false,version:inactive.version})).status,200);
    assert.equal((await req("PUT",{...body,asientos:asientos.map(a=>({...a,categoria:inactive.codigo}))})).status,400);
    const results=await Promise.all([req("PUT",body),req("PUT",body)]);
    assert.deepEqual(results.map(r=>r.status).sort(),[200,409]);
    const saved=await req();assert.equal(saved.status,200);
    const d=(await saved.json()).datos;
    assert.equal(d.version,1);assert.deepEqual(d.configuraciones,configuraciones);
    assert.deepEqual(d.asientos.map((a:{numero:string})=>a.numero),["1","2","3","4"]);
    assert.equal((await req("PUT",body)).status,409);
    const legacy=await fetch(base+"/buses/"+bus.id+"/asientos",{method:"PUT",headers:{Cookie:"rutaec_sesion="+tokens[0],Origin:origin,"Content-Type":"application/json"},body:JSON.stringify({asientos})});
    assert.equal(legacy.status,409);
    assert.deepEqual((await (await req()).json()).datos,d);
  });
  it("CDCA-28: planos históricos no cambian al editar catálogo",async()=>{
    const read=async()=> (await pool.query("SELECT to_jsonb(p) AS datos FROM rutaec.planos_viaje p ORDER BY viaje_id")).rows;
    const before=await read();assert.ok(before.length);
    const {rows:[v]}=await pool.query("SELECT cooperativa_id FROM rutaec.planos_viaje LIMIT 1");
    await pool.query("UPDATE rutaec.categorias_asiento SET nombre='QA plano histórico',version=version+1 WHERE cooperativa_id=$1 AND codigo='NORMAL'",[v.cooperativa_id]);
    assert.deepEqual(await read(),before);
  });

  it("CDCA-28: publica un viaje con plano versionado y conserva su copia tras editar plantilla",async()=>{
    const {rows:[v]}=await pool.query("SELECT * FROM rutaec.viajes WHERE estado='PUBLICADO' LIMIT 1");assert.ok(v);
    await pool.query("UPDATE rutaec.miembros_cooperativa SET cooperativa_id=$1 WHERE usuario_id=$2",[v.cooperativa_id,users[0]]);
    const {rows:[g]}=await pool.query("SELECT grupo_id FROM rutaec.buses WHERE id=$1",[v.bus_id]);
    const {rows:[b]}=await pool.query("INSERT INTO rutaec.buses(cooperativa_id,grupo_id,placa,numero_unidad,color,marca_chasis,marca_carroceria,pisos,capacidad) VALUES($1,$2,'QAH-2828','2829','Blanco','QA','QA',1,2) RETURNING id",[v.cooperativa_id,g.grupo_id]);
    const asientos=[1,2].map(columna=>({numero:String(columna),piso:1,fila:1,columna,categoria:"NORMAL",preferencial:false,accesible:false,activo:true}));
    const configuraciones=[{piso:1,filas:2,columnas:5,pasillo:3,espacios:[{fila:2,columna:4,tipo:"BANO"}]}];
    const put=(version:number,config:unknown,seats:unknown)=>fetch(base+"/buses/"+b.id+"/plano",{method:"PUT",headers:{Cookie:"rutaec_sesion="+tokens[0],Origin:origin,"Content-Type":"application/json"},body:JSON.stringify({version,configuraciones:config,asientos:seats})});
    assert.equal((await put(0,configuraciones,asientos)).status,200);
    const c=await pool.connect();let id:string;
    try{await c.query("BEGIN");
      const {rows:[a]}=await c.query("INSERT INTO rutaec.agenda_bus(cooperativa_id,bus_id,tipo,inicio,fin) SELECT cooperativa_id,$2,'VIAJE',inicio+interval '30 days',fin+interval '30 days' FROM rutaec.agenda_bus WHERE id=$1 RETURNING id",[v.agenda_id,b.id]);
      const {rows:[d]}=await c.query("INSERT INTO rutaec.viajes(cooperativa_id,hoja_ruta_id,frecuencia_id,ruta_id,bus_id,agenda_id,estado,cierre_ventas) VALUES($1,$2,$3,$4,$5,$6,'BORRADOR',$7) RETURNING id",[v.cooperativa_id,v.hoja_ruta_id,v.frecuencia_id,v.ruta_id,b.id,a.id,new Date(Date.now()+86400000*29)]);id=d.id;
      await c.query("INSERT INTO rutaec.paradas_viaje(viaje_id,orden,terminal_id,nombre_snapshot,llegada,salida) SELECT $1,orden,terminal_id,nombre_snapshot,llegada+interval '30 days',salida+interval '30 days' FROM rutaec.paradas_viaje WHERE viaje_id=$2",[id,v.id]);
      await c.query("INSERT INTO rutaec.asientos_viaje(viaje_id,numero,piso,fila,columna,categoria,accesible,preferencial) SELECT $1,numero,piso,fila,columna,categoria,accesible,preferencial FROM rutaec.asientos_bus WHERE bus_id=$2",[id,b.id]);
      await c.query("INSERT INTO rutaec.tarifas_viaje(viaje_id,origen_orden,destino_orden,categoria,importe,fuente_normativa,vigente_desde) SELECT $1,origen_orden,destino_orden,categoria,importe,fuente_normativa,vigente_desde FROM rutaec.tarifas_viaje WHERE viaje_id=$2",[id,v.id]);
      await c.query("UPDATE rutaec.viajes SET estado='PUBLICADO' WHERE id=$1",[id]);await c.query("COMMIT");
    }catch(e){await c.query("ROLLBACK");throw e;}finally{c.release();}
    const snapshot=async()=> (await pool.query("SELECT to_jsonb(p) AS plano,(SELECT jsonb_agg(to_jsonb(s) ORDER BY s.id) FROM rutaec.asientos_viaje s WHERE s.viaje_id=p.viaje_id) AS asientos FROM rutaec.planos_viaje p WHERE p.viaje_id=$1",[id])).rows[0];
    const antes=await snapshot();assert.equal(antes.plano.origen,"PLANO_BUS");assert.equal(antes.plano.version_plano_bus,1);assert.deepEqual(antes.plano.configuraciones,configuraciones);
    assert.equal((await put(1,[{...configuraciones[0],espacios:[{fila:2,columna:5,tipo:"PUERTA"}]}],asientos.map(a=>({...a,fila:2})))).status,200);
    assert.deepEqual(await snapshot(),antes);
  });
});
