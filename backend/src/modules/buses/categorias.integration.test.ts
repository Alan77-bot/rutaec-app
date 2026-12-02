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
    const app=express(); app.use(express.json(),router);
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
});
