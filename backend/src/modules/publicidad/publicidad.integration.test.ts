import assert from "node:assert/strict";
import { after, before, beforeEach, describe, it } from "node:test";
import { createHash, randomBytes, randomUUID } from "node:crypto";
import type { Server } from "node:http";
import type { AddressInfo } from "node:net";
import express from "express";
import { Pool } from "pg";

describe("CDCA-31: contrato de publicidad y permisos reales", {
  skip: process.env.RUTAEC_TEST_PUBLICIDAD !== "1",
}, () => {
  let pool: Pool, server: Server, base: string, hoy: string;
  const coops = [randomUUID(), randomUUID()];
  const personas = [randomUUID(), randomUUID()];
  const frecuencias = [randomUUID(), randomUUID(), randomUUID(), randomUUID()];
  const rutas = [randomUUID(), randomUUID()];
  const resoluciones = [randomUUID(), randomUUID()];
  const tokens = [randomBytes(32).toString("hex"), randomBytes(32).toString("hex")];
  const origen = "http://localhost:5173";

  async function api(path: string, method = "GET", body?: unknown, persona = 0, origin = origen) {
    return fetch(base + path, {
      method,
      headers: {
        Cookie: `rutaec_sesion=${tokens[persona]}`,
        Origin: origin,
        ...(body ? { "Content-Type": "application/json" } : {}),
      },
      ...(body ? { body: JSON.stringify(body) } : {}),
    });
  }
  const ruta = (coop = coops[0]) => `/cooperativas/${coop}/cupo`;
  async function permiso(cupo = 1, extra: Record<string, unknown> = {}) {
    const r = await api(ruta(), "PUT", {
      modalidad: "LIMITADA", cupo, habilitada: true,
      desde: hoy, hasta: hoy, version: 0, ...extra,
    });
    assert.equal(r.status, 200, await r.text());
  }
  async function seleccionar(frecuencia: string) {
    const client = await pool.connect();
    try {
      await client.query("BEGIN");
      await client.query("SET LOCAL lock_timeout='5s'");
      // Orden obligatorio del contrato consumido por PUB-01.
      await client.query("SELECT cooperativa_id FROM rutaec.publicidad_cupos WHERE cooperativa_id=$1 FOR UPDATE", [coops[0]]);
      await client.query("INSERT INTO rutaec.publicidad_selecciones(cooperativa_id,frecuencia_id,seleccionado_por) VALUES($1,$2,$3)", [coops[0], frecuencia, personas[1]]);
      await client.query("COMMIT");
    } catch (e) {
      await client.query("ROLLBACK");
      throw e;
    } finally { client.release(); }
  }
  before(async () => {
    const url = new URL(process.env.DATABASE_URL || "");
    assert.match(url.pathname, /_cdca31_pruebas$/, "Utiliza una base aislada terminada en _cdca31_pruebas");
    assert.ok(["localhost", "127.0.0.1"].includes(url.hostname), "Solo base local aislada");
    pool = new Pool({ connectionString: url.toString(), max: 5 });
    hoy = (await pool.query("SELECT (clock_timestamp() AT TIME ZONE 'America/Guayaquil')::date::text AS hoy")).rows[0].hoy;
    await pool.query("INSERT INTO rutaec.roles(codigo,nombre) VALUES('ADMINISTRADOR','Administrador'),('GERENTE','Gerente') ON CONFLICT DO NOTHING");
    for (let i = 0; i < 2; i++) {
      await pool.query("INSERT INTO rutaec.usuarios(id,correo,nombres,apellidos,tipo_documento,numero_documento,telefono,password_hash,correo_verificado_en) VALUES($1,$2,'QA Publicidad',$3,'OTRO',$4,'0000000000','!sin-acceso',clock_timestamp())", [personas[i], `qa-${personas[i]}@rutaec.test`, String(i), personas[i]]);
      await pool.query("INSERT INTO rutaec.cooperativas(id,ruc,razon_social,nombre_comercial,correo,telefono,direccion) VALUES($1,$2,'QA PUBLICIDAD','QA Publicidad',$3,'0000000000','Entorno aislado')", [coops[i], String(BigInt("0x" + coops[i].replaceAll("-", "").slice(0, 10))).padStart(13, "0"), `qa-${coops[i]}@rutaec.test`]);
      await pool.query("INSERT INTO rutaec.rutas(id,cooperativa_id,nombre) VALUES($1,$2,'QA publicidad')", [rutas[i], coops[i]]);
      await pool.query("INSERT INTO rutaec.resoluciones(id,cooperativa_id,numero,autoridad,fecha_emision,vigente_desde) VALUES($1,$2,$3,'QA',$4,$4)", [resoluciones[i], coops[i], resoluciones[i], hoy]);
      await pool.query("INSERT INTO rutaec.tokens_acceso(usuario_id,proposito,token_hash,vence_en) VALUES($1,'REFRESH',$2,clock_timestamp()+interval '1 hour')", [personas[i], createHash("sha256").update(tokens[i]).digest("hex")]);
    }
    await pool.query("INSERT INTO rutaec.roles_globales(usuario_id,rol) VALUES($1,'ADMINISTRADOR')", [personas[0]]);
    await pool.query("INSERT INTO rutaec.miembros_cooperativa(cooperativa_id,usuario_id,rol) VALUES($1,$2,'GERENTE')", [coops[0], personas[1]]);
    for (let i = 0; i < 4; i++) {
      const coop = i === 3 ? 1 : 0;
      await pool.query("INSERT INTO rutaec.frecuencias(id,cooperativa_id,codigo,ruta_id,resolucion_id,hora_salida) VALUES($1,$2,$3,$4,$5,'09:00')", [frecuencias[i], coops[coop], frecuencias[i], rutas[coop], resoluciones[coop]]);
    }
    process.env.FRONTEND_URL = origen;
    const router = (await import("./publicidad.routes.js")).default;
    const app = express();
    app.use(express.json());
    app.use("/api", (await import("../../routes/index.js")).default);
    app.use(router);
    server = await new Promise<Server>((resolve) => {
      const s = app.listen(0, "127.0.0.1", () => resolve(s));
    });
    base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  });
  beforeEach(async () => {
    await pool.query("DELETE FROM rutaec.publicidad_selecciones WHERE cooperativa_id=ANY($1::uuid[])", [coops]);
    await pool.query("DELETE FROM rutaec.publicidad_cupos_historial WHERE cooperativa_id=ANY($1::uuid[])", [coops]);
    await pool.query("DELETE FROM rutaec.publicidad_cupos WHERE cooperativa_id=ANY($1::uuid[])", [coops]);
  });
  after(async () => {
    if (server) await new Promise<void>((resolve) => server.close(() => resolve()));
    const { prisma } = await import("../../lib/prisma.js");
    await prisma.$disconnect();
    if (!pool) return;
    await pool.query("DELETE FROM rutaec.publicidad_selecciones WHERE cooperativa_id=ANY($1::uuid[])", [coops]);
    await pool.query("DELETE FROM rutaec.publicidad_cupos_historial WHERE cooperativa_id=ANY($1::uuid[])", [coops]);
    await pool.query("DELETE FROM rutaec.publicidad_cupos WHERE cooperativa_id=ANY($1::uuid[])", [coops]);
    await pool.query("DELETE FROM rutaec.frecuencias WHERE id=ANY($1::uuid[])", [frecuencias]);
    await pool.query("DELETE FROM rutaec.rutas WHERE id=ANY($1::uuid[])", [rutas]);
    await pool.query("DELETE FROM rutaec.resoluciones WHERE id=ANY($1::uuid[])", [resoluciones]);
    await pool.query("DELETE FROM rutaec.tokens_acceso WHERE usuario_id=ANY($1::uuid[])", [personas]);
    await pool.query("DELETE FROM rutaec.miembros_cooperativa WHERE usuario_id=ANY($1::uuid[])", [personas]);
    await pool.query("DELETE FROM rutaec.roles_globales WHERE usuario_id=ANY($1::uuid[])", [personas]);
    await pool.query("DELETE FROM rutaec.cooperativas WHERE id=ANY($1::uuid[])", [coops]);
    await pool.query("DELETE FROM rutaec.usuarios WHERE id=ANY($1::uuid[])", [personas]);
    await pool.end();
  });
  it("permite administrar y consultar, y rechaza modificación del gerente y cooperativa ajena", async () => {
    await permiso();
    assert.equal((await api(ruta(), "GET", undefined, 1)).status, 200);
    assert.equal((await api(ruta(coops[1]), "GET", undefined, 1)).status, 404);
    assert.equal((await api(ruta(), "PUT", {}, 1)).status, 403);
    assert.equal((await fetch(base + ruta())).status, 401);
    assert.equal((await api(ruta(), "PUT", {}, 0, "https://ajeno.invalid")).status, 403);
  });
  it("rechaza fecha inválida, cantidad negativa y versión obsoleta y conserva auditoría", async () => {
    await permiso(2);
    assert.equal((await api(ruta(), "PUT", { modalidad: "LIMITADA", cupo: 3, habilitada: true, desde: hoy, hasta: hoy, version: 0 })).status, 409);
    assert.equal((await api(ruta(), "PUT", { modalidad: "LIMITADA", cupo: -1, habilitada: true, desde: hoy, hasta: hoy, version: 1 })).status, 400);
    assert.equal((await api(ruta(), "PUT", { modalidad: "LIMITADA", cupo: 3, habilitada: true, desde: "2026-02-31", hasta: hoy, version: 1 })).status, 400);
    const h = await (await api(`/cooperativas/${coops[0]}/historial`)).json();
    assert.equal(h.datos.length, 1);
    assert.equal(h.datos[0].actor_id, personas[0]);
    assert.equal(h.datos[0].nuevo.cupo, 2);
  });
  it("serializa dos selecciones concurrentes por el último cupo", async () => {
    await permiso(1);
    const r = await Promise.allSettled([seleccionar(frecuencias[0]), seleccionar(frecuencias[1])]);
    assert.equal(r.filter((x) => x.status === "fulfilled").length, 1);
    assert.equal(r.filter((x) => x.status === "rejected").length, 1);
    assert.equal((await pool.query("SELECT count(*)::int AS n FROM rutaec.publicidad_selecciones WHERE cooperativa_id=$1", [coops[0]])).rows[0].n, 1);
  });
  it("rechaza frecuencia de otra cooperativa y cupo cero", async () => {
    await permiso(1);
    await assert.rejects(() => seleccionar(frecuencias[3]));
    await permiso(0, { version: 1 });
    await assert.rejects(() => seleccionar(frecuencias[0]));
  });
  it("coordina una reducción de cupo con una selección simultánea", async () => {
    await permiso(1);
    const [seleccion, cambio] = await Promise.allSettled([
      seleccionar(frecuencias[0]),
      api(ruta(), "PUT", { modalidad: "LIMITADA", cupo: 0, habilitada: true, desde: hoy, hasta: hoy, version: 1 }),
    ]);
    assert.equal(cambio.status, "fulfilled");
    if (cambio.status !== "fulfilled") return;
    assert.ok([200, 409].includes(cambio.value.status));
    const final = (await pool.query("SELECT p.cupo,(SELECT count(*)::int FROM rutaec.publicidad_selecciones s WHERE s.cooperativa_id=p.cooperativa_id) AS usados FROM rutaec.publicidad_cupos p WHERE p.cooperativa_id=$1", [coops[0]])).rows[0];
    assert.ok(final.usados <= final.cupo);
    assert.equal(seleccion.status === "fulfilled", cambio.value.status === 409);
  });
  it("TODAS incluye nuevas frecuencias y vuelve solo a las selecciones conservadas", async () => {
    await permiso(2);
    await seleccionar(frecuencias[0]);
    await permiso(0, { modalidad: "TODAS", version: 1 });
    assert.equal((await pool.query("SELECT count(*)::int AS n FROM rutaec.v_publicidad_frecuencias WHERE cooperativa_id=$1", [coops[0]])).rows[0].n, 3);
    const nueva = randomUUID();
    frecuencias.push(nueva);
    await pool.query("INSERT INTO rutaec.frecuencias(id,cooperativa_id,codigo,ruta_id,resolucion_id,hora_salida) VALUES($1,$2,$3,$4,$5,'12:00')", [nueva, coops[0], nueva, rutas[0], resoluciones[0]]);
    assert.equal((await pool.query("SELECT count(*)::int AS n FROM rutaec.v_publicidad_frecuencias WHERE cooperativa_id=$1", [coops[0]])).rows[0].n, 4);
    await assert.rejects(() => seleccionar(frecuencias[1]));
    assert.equal((await api(ruta(), "PUT", { modalidad: "LIMITADA", cupo: 0, habilitada: true, desde: hoy, hasta: hoy, version: 2 })).status, 409);
    await permiso(1, { version: 2 });
    const filas = (await pool.query("SELECT frecuencia_id FROM rutaec.v_publicidad_frecuencias WHERE cooperativa_id=$1", [coops[0]])).rows;
    assert.deepEqual(filas.map((x) => x.frecuencia_id), [frecuencias[0]]);
  });
  it("rechaza reducir bajo la selección y permite retirar aunque venza el permiso", async () => {
    await permiso(2);
    await seleccionar(frecuencias[0]);
    await seleccionar(frecuencias[1]);
    assert.equal((await api(ruta(), "PUT", { modalidad: "LIMITADA", cupo: 1, habilitada: true, desde: hoy, hasta: hoy, version: 1 })).status, 409);
    await pool.query("UPDATE rutaec.publicidad_cupos SET desde='2000-01-01',hasta='2000-01-02' WHERE cooperativa_id=$1", [coops[0]]);
    await pool.query("DELETE FROM rutaec.publicidad_selecciones WHERE cooperativa_id=$1 AND frecuencia_id=$2", [coops[0], frecuencias[1]]);
    assert.equal((await pool.query("SELECT count(*)::int AS n FROM rutaec.v_publicidad_frecuencias WHERE cooperativa_id=$1", [coops[0]])).rows[0].n, 0);
    await permiso(1, { version: 1 });
  });
  it("sirve destacadas sin sesión desde el router real y mantiene privada la gestión", async () => {
    const leer = async () => {
      const r = await fetch(base + "/api/publicidad/frecuencias-destacadas");
      assert.equal(r.status, 200);
      return (await r.json()).datos as { frecuenciaId: string; etiqueta: string }[];
    };
    assert.deepEqual(await leer(), []);
    assert.equal((await fetch(base + "/api/publicidad/cooperativas/" + coops[0] + "/cupo")).status, 401);
    await permiso(3);
    for (const id of frecuencias.slice(0, 3)) await seleccionar(id);
    await pool.query("INSERT INTO rutaec.publicidad_cupos(cooperativa_id,modalidad,cupo,habilitada,desde,hasta,actualizado_por) VALUES($1,'TODAS',0,true,$2,$2,$3)", [coops[1], hoy, personas[0]]);
    try {
      const datos = await leer();
      assert.deepEqual(new Set(datos.map(x => x.frecuenciaId)), new Set(frecuencias.slice(0, 4)));
      assert.equal(datos.length, 4);
      assert.ok(datos.every(x => x.etiqueta === "Publicidad"));
      await pool.query("UPDATE rutaec.frecuencias SET activa=false WHERE id=$1", [frecuencias[0]]);
      assert.equal((await leer()).length, 3);
      await pool.query("UPDATE rutaec.cooperativas SET activa=false WHERE id=$1", [coops[0]]);
      assert.deepEqual((await leer()).map(x => x.frecuenciaId), [frecuencias[3]]);
      await pool.query("UPDATE rutaec.rutas SET activa=false WHERE id=$1", [rutas[1]]);
      assert.deepEqual(await leer(), []);
    } finally {
      await pool.query("UPDATE rutaec.frecuencias SET activa=true WHERE id=ANY($1::uuid[])", [frecuencias]);
      await pool.query("UPDATE rutaec.cooperativas SET activa=true WHERE id=ANY($1::uuid[])", [coops]);
      await pool.query("UPDATE rutaec.rutas SET activa=true WHERE id=ANY($1::uuid[])", [rutas]);
    }
  });
  it("vigencia es inclusiva en Ecuador y deshabilitar conserva selección e historial", async () => {
    await permiso();
    await seleccionar(frecuencias[0]);
    const client = await pool.connect();
    try {
      await client.query("SET TIME ZONE 'Pacific/Auckland'");
      assert.equal((await client.query("SELECT count(*)::int AS n FROM rutaec.v_publicidad_frecuencias WHERE cooperativa_id=$1", [coops[0]])).rows[0].n, 1);
    } finally { client.release(); }
    await permiso(1, { version: 1, habilitada: false });
    assert.equal((await pool.query("SELECT count(*)::int AS n FROM rutaec.v_publicidad_frecuencias WHERE cooperativa_id=$1", [coops[0]])).rows[0].n, 0);
    assert.equal((await pool.query("SELECT count(*)::int AS n FROM rutaec.publicidad_selecciones WHERE cooperativa_id=$1", [coops[0]])).rows[0].n, 1);
    assert.equal((await pool.query("SELECT count(*)::int AS n FROM rutaec.publicidad_cupos_historial WHERE cooperativa_id=$1", [coops[0]])).rows[0].n, 2);
  });
});
