import assert from 'node:assert/strict';
import { after, before, beforeEach, describe, it } from 'node:test';
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { Pool } from 'pg';
import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

describe('CDCA-41: asignación efectiva y consulta del chofer', { skip: process.env.RUTAEC_TEST_CHOFER_VIAJES !== '1' }, () => {
  let pool: Pool, server: Server, base: string;
  let viajes: { id: string; cooperativa_id: string; bus_id: string; fin: Date }[];
  const usuarios = Array.from({ length: 6 }, () => randomUUID());
  const tokens = usuarios.map(() => randomBytes(32).toString('hex'));
  const origen = 'http://localhost:5173';
  const gestion = (id = viajes[0]!.id) => `/horarios/planificacion/viajes/${id}/chofer`;
  async function api(ruta: string, actor = 0, method = 'GET', body?: unknown, conOrigen = true) {
    return fetch(base + ruta, { method, headers: { Cookie: `rutaec_sesion=${tokens[actor]}`, ...(conOrigen ? { Origin: origen } : {}), ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}) }, ...(body !== undefined ? { body: JSON.stringify(body) } : {}) });
  }
  const asignar = (usuario = usuarios[1], actual: string | null = null) => api(gestion(), 0, 'PUT', { usuario_id: usuario, asignacion_actual_id: actual });
  const detalle = () => `/chofer/viajes/${viajes[0]!.id}`;
  before(async () => {
    const url = new URL(process.env.DATABASE_URL || '');
    assert.match(url.pathname, /_chofer_viajes_pruebas$/);
    assert.ok(['localhost', '127.0.0.1'].includes(url.hostname));
    pool = new Pool({ connectionString: url.toString(), max: 6 });
    viajes = (await pool.query(`SELECT DISTINCT ON (c.ruc) v.id,v.cooperativa_id,v.bus_id,g.fin FROM rutaec.viajes v JOIN rutaec.agenda_bus g ON g.id=v.agenda_id JOIN rutaec.cooperativas c ON c.id=v.cooperativa_id WHERE c.ruc IN ('9990000000001','9990000000002') AND g.inicio>clock_timestamp()+interval '12 hours' ORDER BY c.ruc,g.inicio`)).rows;
    assert.equal(viajes.length, 2, 'Cargar datos_prueba_viajes.sql en esta base efímera');
    const roles = ['GERENTE', 'CHOFER', 'CHOFER', 'GERENTE', 'CHOFER', 'OFICINISTA'];
    for (let i = 0; i < usuarios.length; i++) {
      const coop = i === 3 || i === 4 ? 1 : 0;
      await pool.query(`INSERT INTO rutaec.usuarios(id,correo,nombres,apellidos,tipo_documento,numero_documento,telefono,password_hash,correo_verificado_en) VALUES($1,$2,'QA Chofer',$3,'OTRO',$4,'0000000000','!sin-acceso',clock_timestamp())`, [usuarios[i], `qa-${usuarios[i]}@rutaec.test`, String(i), usuarios[i]]);
      await pool.query('INSERT INTO rutaec.miembros_cooperativa(cooperativa_id,usuario_id,rol) VALUES($1,$2,$3)', [viajes[coop]!.cooperativa_id, usuarios[i], roles[i]]);
      await pool.query(`INSERT INTO rutaec.tokens_acceso(usuario_id,proposito,token_hash,vence_en) VALUES($1,'REFRESH',$2,clock_timestamp()+interval '1 hour')`, [usuarios[i], createHash('sha256').update(tokens[i]!).digest('hex')]);
    }
    process.env.FRONTEND_URL = origen;
    const { default: app } = await import('../../app.js');
    server = await new Promise<Server>(resolve => { const s = app.listen(0, '127.0.0.1', () => resolve(s)); });
    base = `http://127.0.0.1:${(server.address() as AddressInfo).port}/api`;
  });
  beforeEach(async () => {
    await pool.query('DELETE FROM rutaec.viajes_chofer_asignaciones WHERE usuario_id=ANY($1::uuid[])', [usuarios]);
    await pool.query('DELETE FROM rutaec.personal_bus_asignaciones WHERE usuario_id=ANY($1::uuid[])', [usuarios]);
    await pool.query('UPDATE rutaec.usuarios SET activo=true,correo_verificado_en=clock_timestamp() WHERE id=ANY($1::uuid[])', [usuarios]);
    await pool.query("UPDATE rutaec.miembros_cooperativa SET activo=true,rol='CHOFER' WHERE usuario_id=ANY($1::uuid[])", [[usuarios[1], usuarios[2], usuarios[4]]]);
    for (const i of [1, 2, 4]) {
      const viaje = viajes[i === 4 ? 1 : 0]!;
      await pool.query("INSERT INTO rutaec.personal_bus_asignaciones(cooperativa_id,bus_id,usuario_id,puesto,asignado_por) VALUES($1,$2,$3,'CHOFER',$4)", [viaje.cooperativa_id, viaje.bus_id, usuarios[i], usuarios[i === 4 ? 3 : 0]]);
    }
  });
  after(async () => {
    if (server) await new Promise<void>(resolve => server.close(() => resolve()));
    const { prisma } = await import('../../lib/prisma.js'); await prisma.$disconnect();
    if (!pool) return;
    await pool.query('DELETE FROM rutaec.viajes_chofer_asignaciones WHERE usuario_id=ANY($1::uuid[])', [usuarios]);
    await pool.query('DELETE FROM rutaec.personal_bus_asignaciones WHERE usuario_id=ANY($1::uuid[])', [usuarios]);
    await pool.query('DELETE FROM rutaec.tokens_acceso WHERE usuario_id=ANY($1::uuid[])', [usuarios]);
    await pool.query('DELETE FROM rutaec.miembros_cooperativa WHERE usuario_id=ANY($1::uuid[])', [usuarios]);
    await pool.query('DELETE FROM rutaec.usuarios WHERE id=ANY($1::uuid[])', [usuarios]);
    await pool.end();
  });
  it('no concede viajes por la sola asociación general al bus', async () => {
    assert.deepEqual((await (await api('/chofer/viajes', 1)).json()).datos, []);
    assert.equal((await api(detalle(), 1)).status, 404);
    assert.equal((await fetch(base + '/chofer/viajes')).status, 401);
    assert.equal((await api('/chofer/viajes', 5)).status, 403);
  });
  it('gestión exige gerente propio, origen y chofer elegible; valida IDs y versión', async () => {
    assert.equal((await api(gestion(), 1)).status, 403);
    assert.equal((await api(gestion(), 3)).status, 404);
    assert.equal((await api(gestion('invalido'))).status, 400);
    assert.equal((await asignar(usuarios[4])).status, 400);
    assert.equal((await api(gestion(), 0, 'PUT', { usuario_id: usuarios[1], asignacion_actual_id: null }, false)).status, 403);
    assert.equal((await api(gestion(), 0, 'PUT', { usuario_id: usuarios[1] })).status, 400);
  });
  it('asigna solo el viaje elegido y devuelve paradas sin datos de pasajeros', async () => {
    assert.equal((await asignar()).status, 200);
    const r = await api(detalle(), 1); assert.equal(r.status, 200);
    const d = (await r.json()).datos;
    assert.ok(d.paradas.length >= 2); assert.equal(d.id, viajes[0]!.id);
    assert.deepEqual(Object.keys(d).sort(), ['id', 'ruta', 'frecuencia', 'numero_unidad', 'placa', 'inicio', 'fin', 'estado', 'paradas'].sort());
    for (const actor of [2, 4]) assert.equal((await api(detalle() + `?usuario_id=${usuarios[1]}&cooperativa_id=${viajes[0]!.cooperativa_id}`, actor)).status, 404);
    assert.equal((await api(`/chofer/viajes/${viajes[1]!.id}`, 1)).status, 404);
    assert.equal((await api('/chofer/viajes?desde=2026-02-30&hasta=2026-03-01', 1)).status, 400);
  });
  it('sustituye y retira conservando historial; el chofer anterior pierde acceso', async () => {
    const a = (await (await asignar()).json()).datos;
    assert.equal((await asignar(usuarios[2], a.asignacion_actual_id)).status, 200);
    assert.equal((await api(detalle(), 1)).status, 404);
    assert.equal((await api(detalle(), 2)).status, 200);
    const d = (await (await api(gestion())).json()).datos;
    assert.equal(d.historial.length, 2); assert.ok(d.historial.some((x: { retirado_en: string | null }) => x.retirado_en));
    assert.equal((await api(gestion(), 0, 'PUT', { usuario_id: null, asignacion_actual_id: d.asignacion_actual_id })).status, 200);
    assert.equal((await api(detalle(), 2)).status, 404);
    assert.equal((await api(gestion(), 0, 'PUT', { usuario_id: null, asignacion_actual_id: a.asignacion_actual_id })).status, 409);
  });
  it('retiro general revoca de inmediato y una nueva asociación no hereda el viaje', async () => {
    await asignar();
    await pool.query('UPDATE rutaec.personal_bus_asignaciones SET retirado_en=clock_timestamp(),retirado_por=$2 WHERE usuario_id=$1', [usuarios[1], usuarios[0]]);
    assert.equal((await api(detalle(), 1)).status, 404);
    const v = viajes[0]!;
    await pool.query("INSERT INTO rutaec.personal_bus_asignaciones(cooperativa_id,bus_id,usuario_id,puesto,asignado_por) VALUES($1,$2,$3,'CHOFER',$4)", [v.cooperativa_id, v.bus_id, usuarios[1], usuarios[0]]);
    assert.equal((await api(detalle(), 1)).status, 404);
    assert.equal((await api(detalle(), 2)).status, 404);
  });
  it('cuenta, verificación y membresía inactivas revocan acceso también por API', async () => {
    await asignar();
    for (const sql of ["UPDATE rutaec.usuarios SET activo=false WHERE id=$1", "UPDATE rutaec.usuarios SET correo_verificado_en=NULL WHERE id=$1", "UPDATE rutaec.miembros_cooperativa SET activo=false WHERE usuario_id=$1", "UPDATE rutaec.miembros_cooperativa SET rol='OFICINISTA' WHERE usuario_id=$1"]) {
      await pool.query(sql, [usuarios[1]]);
      assert.ok([401, 403, 404].includes((await api(detalle(), 1)).status));
      await pool.query('UPDATE rutaec.usuarios SET activo=true,correo_verificado_en=clock_timestamp() WHERE id=$1', [usuarios[1]]);
      await pool.query("UPDATE rutaec.miembros_cooperativa SET activo=true,rol='CHOFER' WHERE usuario_id=$1", [usuarios[1]]);
    }
  });
  it('vence la asignación sin depender de un proceso de limpieza', async () => {
    await asignar();
    await pool.query("UPDATE rutaec.viajes_chofer_asignaciones SET asignado_en=clock_timestamp()-interval '2 minutes',vence_en=clock_timestamp()-interval '1 minute' WHERE usuario_id=$1", [usuarios[1]]);
    assert.equal((await api(detalle(), 1)).status, 404);
    assert.deepEqual((await (await api('/chofer/viajes', 1)).json()).datos, []);
  });
  it('dos gerentes concurrentes no pisan una asignación que no habían leído', async () => {
    const r = await Promise.all([asignar(usuarios[1]), asignar(usuarios[2])]);
    assert.deepEqual(r.map(x => x.status).sort(), [200, 409]);
    const filas = (await pool.query('SELECT * FROM rutaec.viajes_chofer_asignaciones WHERE viaje_id=$1 AND retirado_en IS NULL', [viajes[0]!.id])).rows;
    assert.equal(filas.length, 1);
  });
  it('publicación asigna solo un chofer inequívoco y conserva el vínculo efectivo', async () => {
    const { prisma } = await import('../../lib/prisma.js');
    const { asignarChoferAlPublicar } = await import('./chofer-viajes.service.js');
    const v = viajes[0]!;
    await prisma.$transaction(tx => asignarChoferAlPublicar(tx, v.cooperativa_id, usuarios[0]!, v.id, v.bus_id, v.fin));
    assert.equal((await api(detalle(), 1)).status, 404, 'Dos candidatos no se eligen arbitrariamente');
    await pool.query('DELETE FROM rutaec.personal_bus_asignaciones WHERE usuario_id=$1', [usuarios[2]]);
    await prisma.$transaction(tx => asignarChoferAlPublicar(tx, v.cooperativa_id, usuarios[0]!, v.id, v.bus_id, v.fin));
    assert.equal((await api(detalle(), 1)).status, 200);
  });
  it('PDF privado rechaza borrador y cooperativa ajena; exporta una matriz extensa sin modificarla', async () => {
    const v = viajes[0]!;
    const [actor] = (await pool.query("SELECT id FROM rutaec.usuarios WHERE correo='prueba.datos@rutaec.test'")).rows;
    let [grupo] = (await pool.query("SELECT id FROM rutaec.grupos_buses WHERE cooperativa_id=$1 AND nombre='QA PDF CDCA41'", [v.cooperativa_id])).rows;
    if (!grupo) [grupo] = (await pool.query("INSERT INTO rutaec.grupos_buses(cooperativa_id,nombre,tipo) VALUES($1,'QA PDF CDCA41','CANTONAL') RETURNING id", [v.cooperativa_id])).rows;
    const dias = Array.from({ length: 8 }, (_, i) => new Date(Date.now() + (i + 1) * 86400000).toISOString().slice(0, 10));
    const celdas = dias.flatMap(fecha => Array.from({ length: 24 }, (_, posicion) => ({ fecha, posicion, nombre: `Frecuencia QA ${posicion + 1} / Riobamba - Ambato - Quito / recorrido con paradas intermedias`, tipo: 'FRECUENCIA', estado: 'PROPUESTO', unidad: String(40 + posicion), placa: `QA-${40 + posicion}`, salida: `${fecha}T12:00:00Z`, llegada: `${fecha}T15:30:00Z`, sustitucion: posicion === 0 })));
    const propuesta = { grupo: { id: grupo.id, nombre: 'Grupo de frecuencias de prueba con nombre extenso para comprobar los saltos de página' }, fechas: dias, celdas };
    let [p] = (await pool.query('SELECT id,version,estado FROM rutaec.programaciones WHERE grupo_id=$1 AND desde=$2 AND hasta=$3', [grupo.id, dias[0], dias.at(-1)])).rows;
    if (!p) {
      const id = randomUUID();
      await pool.query(`INSERT INTO rutaec.programaciones(id,cooperativa_id,grupo_id,desde,hasta,clave_guardado,entrada,propuesta,creado_por,actualizado_por) VALUES($1,$2,$3,$4,$5,$6,'{}',$7,$8,$8)`, [id, v.cooperativa_id, grupo.id, dias[0], dias.at(-1), randomUUID(), JSON.stringify(propuesta), actor.id]);
      p = { id, version: 1, estado: 'BORRADOR' };
    }
    const ruta = `/horarios/planificacion/programaciones/${p.id}/pdf`;
    if (p.estado === 'BORRADOR') {
      assert.equal((await api(ruta)).status, 409);
      await pool.query("UPDATE rutaec.programaciones SET estado='PUBLICADA',publicado_en=clock_timestamp(),clave_publicacion=$2 WHERE id=$1", [p.id, randomUUID()]);
    }
    assert.equal((await api(ruta, 3)).status, 404);
    assert.equal((await api(ruta, 1)).status, 403);
    assert.equal((await fetch(base + ruta)).status, 401);
    assert.equal((await api('/horarios/planificacion/programaciones/invalido/pdf')).status, 400);
    const antes = (await pool.query('SELECT * FROM rutaec.programaciones WHERE id=$1', [p.id])).rows[0];
    const r = await api(ruta); assert.equal(r.status, 200);
    assert.match(r.headers.get('content-type') || '', /application\/pdf/);
    assert.match(r.headers.get('cache-control') || '', /private, no-store/);
    const pdf = Buffer.from(await r.arrayBuffer()); assert.equal(pdf.subarray(0, 5).toString(), '%PDF-');
    assert.deepEqual((await pool.query('SELECT * FROM rutaec.programaciones WHERE id=$1', [p.id])).rows[0], antes);
    if (process.env.RUTAEC_PDF_QA_DIR) {
      await mkdir(process.env.RUTAEC_PDF_QA_DIR, { recursive: true });
      await writeFile(join(process.env.RUTAEC_PDF_QA_DIR, 'CDCA-41-matriz-qa.pdf'), pdf);
    }
  });
});
