import assert from "node:assert/strict";
import { after, before, beforeEach, describe, it } from "node:test";
import { createHash, randomBytes, randomUUID } from "node:crypto";
import type { Server } from "node:http";
import type { AddressInfo } from "node:net";
import express from "express";
import { Pool } from "pg";

describe("CDCA-30: personal general del bus", { skip: process.env.RUTAEC_TEST_PERSONAL !== "1" }, () => {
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
    assert.match(url.pathname, /_personal_pruebas$/);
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
    const app = express(); app.use(express.json(), router);
    server = await new Promise<Server>((resolve) => { const s = app.listen(0, "127.0.0.1", () => resolve(s)); });
    base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  });
  beforeEach(async () => {
    await pool.query("DELETE FROM rutaec.personal_bus_asignaciones WHERE cooperativa_id=ANY($1::uuid[])", [coops]);
    await pool.query("UPDATE rutaec.usuarios SET activo=true WHERE id=$1", [personas[2]]);
  });
  after(async () => {
    if (server) await new Promise<void>((resolve) => server.close(() => resolve()));
    const { prisma } = await import("../../lib/prisma.js"); await prisma.$disconnect();
    if (!pool) return;
    await pool.query("DELETE FROM rutaec.personal_bus_asignaciones WHERE cooperativa_id=ANY($1::uuid[])", [coops]);
    await pool.query("DELETE FROM rutaec.tokens_acceso WHERE usuario_id=ANY($1::uuid[])", [personas]);
    await pool.query("DELETE FROM rutaec.miembros_cooperativa WHERE usuario_id=ANY($1::uuid[])", [personas]);
    await pool.query("DELETE FROM rutaec.usuarios WHERE id=ANY($1::uuid[])", [personas]);
    await pool.query("DELETE FROM rutaec.buses WHERE id=ANY($1::uuid[])", [buses]);
    await pool.query("DELETE FROM rutaec.grupos_buses WHERE id=ANY($1::uuid[])", [grupos]);
    await pool.query("DELETE FROM rutaec.cooperativas WHERE id=ANY($1::uuid[])", [coops]);
    await pool.end();
  });
  it("lista solo choferes/ayudantes activos y verificados de la cooperativa", async () => {
    const r = await api("/personal-disponible"); assert.equal(r.status, 200);
    const d = (await r.json()).datos; assert.deepEqual(new Set(d.map((x: any) => x.id)), new Set([personas[2], personas[3]]));
  });
  it("asigna ambos puestos y repetir alta en el mismo bus no duplica", async () => {
    const a = await api(ruta(), "POST", { usuarioId: personas[2] }); assert.equal(a.status, 201); const id = (await a.json()).datos.id;
    const b = await api(ruta(), "POST", { usuarioId: personas[2] }); assert.equal((await b.json()).datos.id, id);
    assert.equal((await api(ruta(), "POST", { usuarioId: personas[3] })).status, 201);
    const filas = (await (await api(ruta())).json()).datos; assert.equal(filas.length, 2); assert.ok(filas.every((x: any) => x.habilitado && !x.retirado_en));
  });
  it("rechaza personal ajeno, inactivo, sin verificar y rol de oficinista", async () => {
    for (const i of [4, 5, 6, 7]) assert.equal((await api(ruta(), "POST", { usuarioId: personas[i] })).status, 400);
    assert.equal((await api(ruta(buses[2]))).status, 404);
    assert.equal((await fetch(base + ruta())).status, 401);
    assert.equal((await api("/buses/no-uuid/personal")).status, 400);
  });
  it("dos asignaciones simultáneas dejan una sola relación activa", async () => {
    const r = await Promise.all([api(ruta(), "POST", { usuarioId: personas[2] }), api(ruta(buses[1]), "POST", { usuarioId: personas[2] })]);
    assert.deepEqual(r.map((x) => x.status).sort(), [201, 409]);
    assert.equal((await pool.query("SELECT count(*)::int AS n FROM rutaec.personal_bus_asignaciones WHERE usuario_id=$1 AND retirado_en IS NULL", [personas[2]])).rows[0].n, 1);
  });
  it("retira una asignación de cuenta inactiva conservando historia y actor", async () => {
    const d = (await (await api(ruta(), "POST", { usuarioId: personas[2] })).json()).datos;
    await pool.query("UPDATE rutaec.usuarios SET activo=false WHERE id=$1", [personas[2]]);
    assert.equal((await api(ruta() + `/${d.id}/retirar`, "POST", {})).status, 200);
    const fila = (await pool.query("SELECT * FROM rutaec.personal_bus_asignaciones WHERE id=$1", [d.id])).rows[0];
    assert.ok(fila.retirado_en >= fila.asignado_en); assert.equal(fila.retirado_por, personas[0]); assert.equal(fila.puesto, "CHOFER");
    assert.equal((await api(ruta() + `/${d.id}/retirar`, "POST", {})).status, 409);
  });
  it("retirar permite trasladar conservando cuenta e historial", async () => {
    const d = (await (await api(ruta(), "POST", { usuarioId: personas[2] })).json()).datos;
    assert.equal((await api(ruta() + `/${d.id}/retirar`, "POST", {})).status, 200);
    assert.equal((await api(ruta(buses[1]), "POST", { usuarioId: personas[2] })).status, 201);
    const filas = (await pool.query("SELECT retirado_en FROM rutaec.personal_bus_asignaciones WHERE usuario_id=$1", [personas[2]])).rows;
    assert.equal(filas.length, 2); assert.equal(filas.filter((x) => !x.retirado_en).length, 1);
    assert.equal((await pool.query("SELECT count(*)::int AS n FROM rutaec.usuarios WHERE id=$1", [personas[2]])).rows[0].n, 1);
  });
});
