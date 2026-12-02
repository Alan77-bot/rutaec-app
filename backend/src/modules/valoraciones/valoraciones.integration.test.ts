import assert from 'node:assert/strict';
import {before,after,describe,it} from 'node:test';
import {randomUUID,randomBytes,createHash} from 'node:crypto';
import express from 'express';
import {Pool} from 'pg';
import type {Server} from 'node:http';
import type {AddressInfo} from 'node:net';

// Solo datos sintéticos en base aislada. Requiere el seed de viajes del proyecto.
// Conserva el historial QA; no inicia workers ni envía correos.
describe('CDCA-32: valoraciones por boleto', {skip:process.env.RUTAEC_TEST_VALORACIONES!=='1'},()=>{
 let pool:Pool,server:Server,base:string,coop:string,otra:string,viaje:any,boletoFuturo:string;
 const usuarios=Array.from({length:4},()=>randomUUID());
 const tokens=usuarios.map(()=>randomBytes(32).toString('hex'));
 const boletos:string[]=[];
 async function api(path:string,method='GET',body?:unknown,actor=0){
  const r=await fetch(base+path,{method,headers:{Origin:'http://localhost:5173',Cookie:`rutaec_sesion=${tokens[actor]}`,'Content-Type':'application/json'},...(body?{body:JSON.stringify(body)}:{})});
  return {status:r.status,b:await r.json()};
 }
 const valor=(n=5,version=0)=>({puntuacion:n,comentario:'Buen servicio y viaje cómodo',version});
 before(async()=>{
  const url=new URL(process.env.DATABASE_URL||'');assert.match(url.pathname,/_valoraciones_pruebas$/);assert.ok(['127.0.0.1','localhost'].includes(url.hostname));
  pool=new Pool({connectionString:url.toString()});
  const coops=(await pool.query("SELECT id FROM rutaec.cooperativas WHERE ruc IN ('9990000000001','9990000000002') ORDER BY ruc")).rows;assert.equal(coops.length,2,'Cargar database/scripts/datos_prueba_viajes.sql en esta base aislada.');
  coop=coops[0].id;otra=coops[1].id;
  await pool.query("INSERT INTO rutaec.roles(codigo,nombre) VALUES('CLIENTE','Cliente'),('GERENTE','Gerente') ON CONFLICT DO NOTHING");
  for(let n=0;n<usuarios.length;n++){
   await pool.query("INSERT INTO rutaec.usuarios(id,correo,nombres,apellidos,tipo_documento,numero_documento,telefono,password_hash,correo_verificado_en) VALUES($1,$2,'QA','Valoraciones','OTRO',$3,'0000000000','!sin-acceso',clock_timestamp())",[usuarios[n],`qa-${usuarios[n]}@rutaec.test`,usuarios[n]]);
   if(n<2)await pool.query("INSERT INTO rutaec.roles_globales(usuario_id,rol) VALUES($1,'CLIENTE')",[usuarios[n]]);
   else await pool.query("INSERT INTO rutaec.miembros_cooperativa(cooperativa_id,usuario_id,rol) VALUES($1,$2,'GERENTE')",[n===2?coop:otra,usuarios[n]]);
   await pool.query("INSERT INTO rutaec.tokens_acceso(usuario_id,proposito,token_hash,vence_en) VALUES($1,'REFRESH',$2,clock_timestamp()+interval '1 hour')",[usuarios[n],createHash('sha256').update(tokens[n]).digest('hex')]);
  }
  viaje=(await pool.query("SELECT v.id,v.agenda_id FROM rutaec.viajes v JOIN rutaec.agenda_bus a ON a.id=v.agenda_id WHERE v.cooperativa_id=$1 AND v.estado='PUBLICADO' AND a.inicio>clock_timestamp() ORDER BY a.inicio LIMIT 1",[coop])).rows[0];assert.ok(viaje);
  const futuro=viaje.id;
  // Construye una copia sintética cerrada, sin mover ninguna agenda publicada.
  const agenda=randomUUID(),pasado=randomUUID();
  await pool.query("INSERT INTO rutaec.agenda_bus(id,cooperativa_id,bus_id,tipo,inicio,fin) SELECT $1,cooperativa_id,bus_id,'VIAJE',clock_timestamp()-interval '20 years'-interval '1 day',clock_timestamp()-interval '20 years' FROM rutaec.agenda_bus WHERE id=$2",[agenda,viaje.agenda_id]);
  await pool.query("INSERT INTO rutaec.viajes(id,cooperativa_id,hoja_ruta_id,frecuencia_id,ruta_id,bus_id,agenda_id,cierre_ventas) SELECT $1,cooperativa_id,hoja_ruta_id,frecuencia_id,ruta_id,bus_id,$2,clock_timestamp()-interval '20 years' FROM rutaec.viajes WHERE id=$3",[pasado,agenda,futuro]);
  await pool.query("INSERT INTO rutaec.asientos_viaje(viaje_id,numero,piso,fila,columna,categoria,accesible,preferencial,vendible) SELECT $1,numero,piso,fila,columna,categoria,accesible,preferencial,vendible FROM rutaec.asientos_viaje WHERE viaje_id=$2",[pasado,futuro]);
  await pool.query("INSERT INTO rutaec.paradas_viaje(viaje_id,orden,terminal_id,nombre_snapshot,llegada,salida,permite_subida,permite_bajada) SELECT $1,orden,terminal_id,nombre_snapshot,llegada-interval '20 years',salida-interval '20 years',permite_subida,permite_bajada FROM rutaec.paradas_viaje WHERE viaje_id=$2",[pasado,futuro]);
  await pool.query("INSERT INTO rutaec.tarifas_viaje(viaje_id,origen_orden,destino_orden,categoria,importe,moneda,fuente_normativa,vigente_desde,vigente_hasta) SELECT $1,origen_orden,destino_orden,categoria,importe,moneda,fuente_normativa,vigente_desde,vigente_hasta FROM rutaec.tarifas_viaje WHERE viaje_id=$2",[pasado,futuro]);
  await pool.query("UPDATE rutaec.viajes SET estado='CERRADO' WHERE id=$1",[pasado]);
  viaje={id:pasado,agenda_id:agenda};
  const tarifa=(await pool.query("SELECT * FROM rutaec.tarifas_viaje WHERE viaje_id=$1 AND categoria='NORMAL' ORDER BY origen_orden,destino_orden LIMIT 1",[viaje.id])).rows[0];
  const asientos=(await pool.query("SELECT id FROM rutaec.asientos_viaje WHERE viaje_id=$1 AND categoria='NORMAL' ORDER BY numero LIMIT 16",[viaje.id])).rows;assert.equal(asientos.length,16);
  const compra=randomUUID();
  await pool.query("INSERT INTO rutaec.compras(id,comprador_id,cooperativa_id,viaje_id,creado_por,canal,estado,correo_destino,total,confirmada_en) VALUES($1,$2,$3,$4,$2,'WEB','CONFIRMADA','qa@rutaec.test',80,clock_timestamp())",[compra,usuarios[0],coop,viaje.id]);
  for(const asiento of asientos){
   const pasajero=randomUUID(),detalle=randomUUID(),boleto=randomUUID();
   await pool.query("INSERT INTO rutaec.pasajeros(id,comprador_id,nombres,apellidos,fecha_nacimiento,tipo_documento,numero_documento) VALUES($1,$2,'QA','Pasajero','1990-01-01','OTRO',$3)",[pasajero,usuarios[0],pasajero]);
   await pool.query("INSERT INTO rutaec.detalle_compra(id,compra_id,comprador_id,cooperativa_id,viaje_id,pasajero_id,asiento_id,origen_orden,destino_orden,categoria,tarifa_id,pasajero_snapshot,asiento_snapshot,precio_base,estado) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,'NORMAL',$10,'{}','{}',5,'CONFIRMADO')",[detalle,compra,usuarios[0],coop,viaje.id,pasajero,asiento.id,tarifa.origen_orden,tarifa.destino_orden,tarifa.id]);
   await pool.query("INSERT INTO rutaec.boletos(id,detalle_id,compra_id,datos_emision) VALUES($1,$2,$3,'{}')",[boleto,detalle,compra]);boletos.push(boleto);
  }
  // Un boleto futuro separado, con las mismas relaciones sintéticas de prueba.
  const cf=randomUUID(),pf=randomUUID(),df=randomUUID();boletoFuturo=randomUUID();
  const tf=(await pool.query("SELECT * FROM rutaec.tarifas_viaje WHERE viaje_id=$1 AND categoria='NORMAL' LIMIT 1",[futuro])).rows[0];
  const af=(await pool.query("SELECT id FROM rutaec.asientos_viaje WHERE viaje_id=$1 AND categoria='NORMAL' LIMIT 1",[futuro])).rows[0];
  await pool.query("INSERT INTO rutaec.compras(id,comprador_id,cooperativa_id,viaje_id,creado_por,canal,estado,correo_destino,total) VALUES($1,$2,$3,$4,$2,'WEB','CONFIRMADA','qa@rutaec.test',5)",[cf,usuarios[0],coop,futuro]);
  await pool.query("INSERT INTO rutaec.pasajeros(id,comprador_id,nombres,apellidos,fecha_nacimiento,tipo_documento,numero_documento) VALUES($1,$2,'QA','Futuro','1990-01-01','OTRO',$3)",[pf,usuarios[0],pf]);
  await pool.query("INSERT INTO rutaec.detalle_compra(id,compra_id,comprador_id,cooperativa_id,viaje_id,pasajero_id,asiento_id,origen_orden,destino_orden,categoria,tarifa_id,pasajero_snapshot,asiento_snapshot,precio_base,estado) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,'NORMAL',$10,'{}','{}',5,'CONFIRMADO')",[df,cf,usuarios[0],coop,futuro,pf,af.id,tf.origen_orden,tf.destino_orden,tf.id]);
  await pool.query("INSERT INTO rutaec.boletos(id,detalle_id,compra_id,datos_emision) VALUES($1,$2,$3,'{}')",[boletoFuturo,df,cf]);
  process.env.FRONTEND_URL='http://localhost:5173';const app=express();app.use(express.json(),(await import('./valoraciones.routes.js')).default);
  server=await new Promise<Server>(resolve=>{const s=app.listen(0,'127.0.0.1',()=>resolve(s));});base=`http://127.0.0.1:${(server.address() as AddressInfo).port}`;
 });
 after(async()=>{
  if(server)await new Promise<void>(resolve=>server.close(()=>resolve()));
  const {prisma}=await import('../../lib/prisma.js');await prisma.$disconnect();
  if(pool){await pool.query('UPDATE rutaec.tokens_acceso SET revocado_en=clock_timestamp() WHERE usuario_id=ANY($1::uuid[])',[usuarios]);await pool.end();}
 });
 it('viaje futuro no permite valorar; llegada del servidor habilita el pasado',async()=>{
  const d=await api(`/boletos/${boletoFuturo}`);assert.equal(d.status,200);assert.equal(d.b.datos.puedeValorar,false);
  assert.equal((await api(`/boletos/${boletoFuturo}`,'PUT',valor())).status,409);
  assert.equal((await api(`/boletos/${boletos[0]}`)).b.datos.puedeValorar,true);
 });
 it('crea una opinión por boleto y promedio de todas, aunque solo muestre doce',async()=>{
  for(let n=0;n<14;n++){const r=await api(`/boletos/${boletos[n]}`,'PUT',valor(n===13?1:5));assert.equal(r.status,200,JSON.stringify(r.b));}
  const r=await api(`/cooperativas/${coop}`);assert.equal(r.b.datos.total,14);assert.equal(r.b.datos.promedio,4.7);assert.equal(r.b.datos.comentarios.length,12);
  for(const x of r.b.datos.comentarios)assert.deepEqual(Object.keys(x).sort(),['comentario','creada_en','id','puntuacion']);
 });
 it('creación duplicada y dos ediciones simultáneas no sobrescriben',async()=>{
  assert.equal((await api(`/boletos/${boletos[0]}`,'PUT',valor())).status,409);
  const rs=await Promise.all([api(`/boletos/${boletos[0]}`,'PUT',valor(4,1)),api(`/boletos/${boletos[0]}`,'PUT',valor(3,1))]);assert.deepEqual(rs.map(r=>r.status).sort(),[200,409]);
 });
 it('solo comprador escribe y rechaza contacto sin cambiar el comentario guardado',async()=>{
  assert.equal((await api(`/boletos/${boletos[0]}`,'GET',undefined,1)).status,404);
  const r=await api(`/boletos/${boletos[0]}`);const v=r.b.datos.valoracion;
  const invalido=await api(`/boletos/${boletos[0]}`,'PUT',{...valor(5,v.version),comentario:'Escríbeme a ana@example.com'});assert.equal(invalido.status,400);
  assert.equal((await api(`/boletos/${boletos[0]}`)).b.datos.valoracion.comentario,v.comentario);
 });
 it('moderación restringida registra motivo; edición del autor no vuelve a publicar',async()=>{
  let v=(await api(`/boletos/${boletos[0]}`)).b.datos.valoracion;
  assert.equal((await api(`/gestion/${v.id}`,'PATCH',{oculta:true,motivo:'Revisión QA',version:v.version},3)).status,404);
  const ocultar=await api(`/gestion/${v.id}`,'PATCH',{oculta:true,motivo:'Revisión QA',version:v.version},2);assert.equal(ocultar.status,200);
  v=(await api(`/boletos/${boletos[0]}`)).b.datos.valoracion;assert.equal((await api(`/boletos/${boletos[0]}`,'PUT',valor(5,v.version))).status,200);
  v=(await api(`/boletos/${boletos[0]}`)).b.datos.valoracion;assert.equal(v.oculta,true);assert.equal((await api(`/cooperativas/${coop}`)).b.datos.total,13);
  assert.equal((await api(`/gestion/${v.id}`,'PATCH',{oculta:false,motivo:'Corregido tras revisión',version:v.version},2)).status,200);
  assert.equal((await api(`/cooperativas/${coop}`)).b.datos.total,14);
  assert.ok((await pool.query('SELECT count(*)::int n FROM rutaec.valoraciones_historial WHERE valoracion_id=$1',[v.id])).rows[0].n>=4);
 });
 it('anular boleto retira la opinión pública sin eliminarla ni permitir edición',async()=>{
  await pool.query("UPDATE rutaec.boletos SET estado='ANULADO',anulado_en=clock_timestamp(),motivo_anulacion='QA' WHERE id=$1",[boletos[1]]);
  assert.equal((await api(`/cooperativas/${coop}`)).b.datos.total,13);
  const v=(await api(`/boletos/${boletos[1]}`)).b.datos;assert.equal(v.puedeValorar,false);assert.ok(v.valoracion);
  assert.equal((await api(`/boletos/${boletos[1]}`,'PUT',valor(5,v.valoracion.version))).status,409);
 });
});
