import assert from "node:assert/strict";
import { after, before, beforeEach, describe, it } from "node:test";
import { createHash, randomBytes, randomUUID } from "node:crypto";
import type { Server } from "node:http";
import type { AddressInfo } from "node:net";
import express from "express";
import { Pool } from "pg";

describe("CDCA-29: guardado atómico del bus", { skip: process.env.RUTAEC_TEST_GUARDADO !== "1" }, () => {
  let pool: Pool, server: Server, base: string;
  const coops = [randomUUID(), randomUUID()];
  const grupos = [randomUUID(), randomUUID()];
  const buses = [randomUUID(), randomUUID(), randomUUID()];
  const personas = Array.from({ length: 8 }, () => randomUUID());
  const roles = ["GERENTE", "GERENTE", "CHOFER", "AYUDANTE", "CHOFER", "CHOFER", "CHOFER", "OFICINISTA"];
  const tokens = [randomBytes(32).toString("hex"), randomBytes(32).toString("hex")];
  const origen = "http://localhost:5173";
  const ruta = (bus = buses[0]) => `/buses/${bus}/personal`;
  async function api(path: string, method = "GET", body?: unknown, actor = 0) {
    return fetch(base + path, { method, headers: { Cookie: `rutaec_sesion=${tokens[actor]}`, Origin: origen, ...(body ? { "Content-Type": "application/json" } : {}) }, ...(body ? { body: JSON.stringify(body) } : {}) });
  }
  before(async () => {
    const url = new URL(process.env.DATABASE_URL || "");
    assert.match(url.pathname, /_guardado_pruebas$/);
    assert.ok(["localhost", "127.0.0.1"].includes(url.hostname));
    pool = new Pool({ connectionString: url.toString(), max: 5 });
    await pool.query("INSERT INTO rutaec.roles(codigo,nombre) VALUES('GERENTE','Gerente'),('OFICINISTA','Oficinista') ON CONFLICT DO NOTHING");
    for (let i = 0; i < 2; i++) {
      await pool.query("INSERT INTO rutaec.cooperativas(id,ruc,razon_social,nombre_comercial,correo,telefono,direccion) VALUES($1,$2,'QA PERSONAL','QA Personal',$3,'0000000000','Entorno aislado')", [coops[i], String(BigInt("0x" + coops[i].replaceAll("-", "").slice(0, 10))).padStart(13, "0"), `qa-${coops[i]}@rutaec.test`]);
      await pool.query("INSERT INTO rutaec.grupos_buses(id,cooperativa_id,nombre,tipo) VALUES($1,$2,'QA','CANTONAL')", [grupos[i], coops[i]]);
    }
    for (let i = 0; i < 3; i++) {
      const coop = i === 2 ? 1 : 0;
      await pool.query("INSERT INTO rutaec.buses(id,cooperativa_id,grupo_id,placa,numero_unidad,color,marca_chasis,marca_carroceria,pisos,capacidad) VALUES($1,$2,$3,$4,$5,'Azul','QA','QA',1,4)", [buses[i], coops[coop], grupos[coop], `QA-${buses[i].slice(0, 8)}`, `QA-${i}`]);
    }
    for (let i = 0; i < personas.length; i++) {
      const coop = [1, 4].includes(i) ? 1 : 0;
      await pool.query("INSERT INTO rutaec.usuarios(id,correo,nombres,apellidos,tipo_documento,numero_documento,telefono,password_hash,correo_verificado_en,activo) VALUES($1,$2,'QA Personal',$3,'OTRO',$4,'0000000000','!sin-acceso',CASE WHEN $5 THEN NULL ELSE clock_timestamp() END,$6)", [personas[i], `qa-${personas[i]}@rutaec.test`, String(i), personas[i], i === 6, i !== 5]);
      await pool.query("INSERT INTO rutaec.miembros_cooperativa(cooperativa_id,usuario_id,rol) VALUES($1,$2,$3)", [coops[coop], personas[i], roles[i]]);
    }
    for (let i = 0; i < 2; i++) await pool.query("INSERT INTO rutaec.tokens_acceso(usuario_id,proposito,token_hash,vence_en) VALUES($1,'REFRESH',$2,clock_timestamp()+interval '1 hour')", [personas[i], createHash("sha256").update(tokens[i]).digest("hex")]);
    process.env.FRONTEND_URL = origen;
    const router = (await import("./personal.routes.js")).default;
    const app = express(); app.use(express.json(), (await import("./flota.guardado.routes.js")).default, router);
    server = await new Promise<Server>((resolve) => { const s = app.listen(0, "127.0.0.1", () => resolve(s)); });
    base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  });
  beforeEach(async () => {
    await pool.query("DELETE FROM rutaec.personal_bus_asignaciones WHERE cooperativa_id=ANY($1::uuid[])", [coops]);
    await pool.query("UPDATE rutaec.usuarios SET activo=true WHERE id=$1", [personas[2]]);
    await pool.query("DELETE FROM rutaec.planos_bus WHERE cooperativa_id=ANY($1::uuid[])", [coops]);
    await pool.query("DELETE FROM rutaec.asientos_bus WHERE bus_id IN (SELECT id FROM rutaec.buses WHERE cooperativa_id=ANY($1::uuid[]))", [coops]);
  });
  after(async () => {
    if (server) await new Promise<void>((resolve) => server.close(() => resolve()));
    const { prisma } = await import("../../lib/prisma.js"); await prisma.$disconnect();
    if (!pool) return;
    for (const table of ['personal_bus_asignaciones','reservas_numeracion_bus','planos_bus']) await pool.query(`DELETE FROM rutaec.${table} WHERE cooperativa_id=ANY($1::uuid[])`,[coops]);
    await pool.query("DELETE FROM rutaec.asientos_bus WHERE bus_id IN (SELECT id FROM rutaec.buses WHERE cooperativa_id=ANY($1::uuid[]))",[coops]);
    await pool.query("DELETE FROM rutaec.buses WHERE cooperativa_id=ANY($1::uuid[])",[coops]);
    await pool.query("DELETE FROM rutaec.grupos_buses WHERE cooperativa_id=ANY($1::uuid[])",[coops]);
    await pool.query("DELETE FROM rutaec.categorias_asiento WHERE cooperativa_id=ANY($1::uuid[])",[coops]);
    await pool.query("DELETE FROM rutaec.tokens_acceso WHERE usuario_id=ANY($1::uuid[])",[personas]);
    await pool.query("DELETE FROM rutaec.miembros_cooperativa WHERE usuario_id=ANY($1::uuid[])",[personas]);
    await pool.query("DELETE FROM rutaec.usuarios WHERE id=ANY($1::uuid[])",[personas]);
    await pool.query("DELETE FROM rutaec.cooperativas WHERE id=ANY($1::uuid[])",[coops]);
    await pool.end();
  });
  const cuerpo=(id?:string)=>({id,version:0,asignacionesEsperadas:[],bus:{placa:'QA-'+randomUUID().slice(0,8),color:'Verde',marcaChasis:'QA',marcaCarroceria:'QA',pisos:1,capacidad:4,alcance:'CANTONAL',grupoId:grupos[0],anio:null,imagenUrl:null,comodidades:[]},asientos:[1,2,4,5].map((columna,n)=>({numero:String(n+1),piso:1,fila:1,columna,categoria:'NORMAL',preferencial:false,accesible:false,activo:true})),configuraciones:[{piso:1,filas:1,columnas:5,pasillo:0,espacios:[]}],personal:[] as string[],reservaId:''});
  it('reserva concurrentemente números únicos y repetir solicitud mantiene número sin crear buses',async()=>{
    const antes=(await pool.query('SELECT count(*)::int n FROM rutaec.buses WHERE cooperativa_id=$1',[coops[0]])).rows[0].n;
    const ids=Array.from({length:6},()=>randomUUID());
    const rs=await Promise.all(ids.map(solicitudId=>api('/reservar-numero','POST',{solicitudId})));
    assert.ok(rs.every(r=>r.status===200));const datos=await Promise.all(rs.map(r=>r.json()));assert.equal(new Set(datos.map(r=>r.datos.numeroUnidad)).size,6);
    assert.equal((await (await api('/reservar-numero','POST',{solicitudId:ids[0]})).json()).datos.numeroUnidad,datos[0].datos.numeroUnidad);
    assert.equal((await pool.query('SELECT count(*)::int n FROM rutaec.buses WHERE cooperativa_id=$1',[coops[0]])).rows[0].n,antes);
  });
  it('alta completa y reintento idempotente conservan un bus y cuatro asientos',async()=>{
    const b=cuerpo();b.reservaId=(await (await api('/reservar-numero','POST',{solicitudId:randomUUID()})).json()).datos.reservaId;
    const r=await api('/guardar-bus','POST',b);const datos=await r.json();assert.equal(r.status,201,JSON.stringify(datos));
    const r2=await api('/guardar-bus','POST',b);assert.equal((await r2.json()).datos.id,datos.datos.id);
    assert.equal((await pool.query('SELECT count(*)::int n FROM rutaec.asientos_bus WHERE bus_id=$1',[datos.datos.id])).rows[0].n,4);
  });
  it('dos editores con la misma versión no se sobrescriben',async()=>{
    const b=cuerpo(buses[0]);const rs=await Promise.all([api('/guardar-bus','POST',b),api('/guardar-bus','POST',b)]);assert.deepEqual(rs.map(r=>r.status).sort(),[200,409]);
  });
  it('un cambio externo de personal invalida el formulario y el retiro actualizado conserva historia',async()=>{
    const a=await api(ruta(),'POST',{usuarioId:personas[2]});const asociacion=(await a.json()).datos;
    const b=cuerpo(buses[0]);assert.equal((await api('/guardar-bus','POST',b)).status,409);
    (b.asignacionesEsperadas as string[]).push(asociacion.id);const r=await api('/guardar-bus','POST',b);assert.equal(r.status,200,JSON.stringify(await r.json()));
    const h=(await pool.query('SELECT retirado_en FROM rutaec.personal_bus_asignaciones WHERE id=$1',[asociacion.id])).rows[0];assert.ok(h.retirado_en);
  });
  it('personal inválido revierte también datos, plano y asientos',async()=>{
    const anterior=(await pool.query('SELECT color,placa FROM rutaec.buses WHERE id=$1',[buses[0]])).rows[0];const b=cuerpo(buses[0]);b.personal=[personas[7]];
    const r=await api('/guardar-bus','POST',b);assert.equal(r.status,400,JSON.stringify(await r.json()));
    assert.deepEqual((await pool.query('SELECT color,placa FROM rutaec.buses WHERE id=$1',[buses[0]])).rows[0],anterior);
    assert.equal((await pool.query('SELECT count(*)::int n FROM rutaec.planos_bus WHERE bus_id=$1',[buses[0]])).rows[0].n,0);
  });
  it('rechaza editar bus ajeno y categorías no habilitadas',async()=>{
    assert.equal((await api('/guardar-bus','POST',cuerpo(buses[2]))).status,404);
    const b=cuerpo(buses[0]);b.asientos[0].categoria='AJENA';assert.equal((await api('/guardar-bus','POST',b)).status,400);
  });
});
