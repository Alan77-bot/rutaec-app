import assert from 'node:assert/strict';
import { after, before, describe, it } from 'node:test';
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { Pool } from 'pg';

describe('Entrega CDCA-36/37/40/42: API y persistencia', { skip: process.env.RUTAEC_TEST_ENTREGA !== '1' }, () => {
  let pool: Pool, server: Server, base: string, frecuencia: string, otraFrecuencia: string, grupo: string, bus: string, coop: string, ajena: string;
  let configuracion: any, publicada: any;
  const usuarios = [randomUUID(), randomUUID(), randomUUID()];
  const tokens = usuarios.map(() => randomBytes(32).toString('hex'));
  const fecha = (n: number) => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Guayaquil' }).format(Date.now() + n * 86400000);
  async function api(ruta: string, actor = 0, method = 'GET', body?: unknown) {
    const r = await fetch(base + ruta, { method, headers: { Cookie: `rutaec_sesion=${tokens[actor]}`, Origin: 'http://localhost:5173', ...(body ? { 'Content-Type': 'application/json' } : {}) }, ...(body ? { body: JSON.stringify(body) } : {}), signal: AbortSignal.timeout(30000) });
    return { status: r.status, body: await r.json() };
  }
  before(async () => {
    const url = new URL(process.env.DATABASE_URL || '');
    assert.ok(['127.0.0.1', 'localhost'].includes(url.hostname));
    assert.ok(url.pathname.endsWith('_ci'), 'Solo base QA terminada en _ci');
    pool = new Pool({ connectionString: url.toString() });
    const filas = (await pool.query("SELECT f.id,f.cooperativa_id,b.id AS bus,b.grupo_id FROM rutaec.frecuencias f JOIN rutaec.cooperativas c ON c.id=f.cooperativa_id JOIN rutaec.buses b ON b.cooperativa_id=c.id WHERE c.ruc='9990000000001' ORDER BY f.id LIMIT 1")).rows;
    assert.equal(filas.length, 1); frecuencia = filas[0].id; coop = filas[0].cooperativa_id; grupo = filas[0].grupo_id; bus = filas[0].bus;
    ajena = (await pool.query("SELECT id FROM rutaec.cooperativas WHERE ruc='9990000000002'")).rows[0].id;
    for (let i = 0; i < usuarios.length; i++) {
      await pool.query("INSERT INTO rutaec.usuarios(id,correo,nombres,apellidos,tipo_documento,numero_documento,telefono,password_hash,correo_verificado_en) VALUES($1,$2,'QA Entrega','Sintética','OTRO',$3,'0000000000','!sin-acceso',clock_timestamp())", [usuarios[i], `${usuarios[i]}@rutaec.test`, usuarios[i]]);
      if (i === 2) await pool.query("INSERT INTO rutaec.roles_globales(usuario_id,rol) VALUES($1,'ADMINISTRADOR')", [usuarios[i]]);
      else await pool.query("INSERT INTO rutaec.miembros_cooperativa(cooperativa_id,usuario_id,rol) VALUES($1,$2,'GERENTE')", [i === 0 ? coop : ajena, usuarios[i]]);
      await pool.query("INSERT INTO rutaec.tokens_acceso(usuario_id,proposito,token_hash,vence_en) VALUES($1,'REFRESH',$2,clock_timestamp()+interval '1 hour')", [usuarios[i], createHash('sha256').update(tokens[i]!).digest('hex')]);
    }
    process.env.FRONTEND_URL = 'http://localhost:5173';
    const { default: app } = await import('../../app.js');
    server = await new Promise<Server>(resolve => { const s = app.listen(0, '127.0.0.1', () => resolve(s)); });
    base = `http://127.0.0.1:${(server.address() as AddressInfo).port}/api`;
  });
  after(async () => {
    if (server) await new Promise<void>(resolve => server.close(() => resolve()));
    // Se conserva la programación publicada inmutable y su actor solo en esta copia QA.
    if (pool) { await pool.query('UPDATE rutaec.tokens_acceso SET revocado_en=clock_timestamp() WHERE usuario_id=ANY($1::uuid[])', [usuarios]); await pool.end(); }
    const { prisma } = await import('../../lib/prisma.js'); await prisma.$disconnect();
  });
  it('autoriza frecuencias propias por grupo y rechaza otra cooperativa', async () => {
    const ruta = `/horarios/grupos-frecuencias/${grupo}`;
    assert.equal((await api(ruta, 1, 'PUT', { frecuencia_ids: [frecuencia] })).status, 404);
    assert.equal((await api(ruta, 0, 'PUT', { frecuencia_ids: [frecuencia] })).status, 200);
    const d = await api('/horarios/grupos-frecuencias'); assert.equal(d.status, 200);
    assert.ok(d.body.datos.grupos.find((g: any) => g.id === grupo).frecuencia_ids.includes(frecuencia));
  });
  it('guarda factores y categorías, redondea al final y rechaza versión vieja o ámbito ajeno', async () => {
    const ruta = `/horarios/tarifas/${frecuencia}`;
    const inicial = await api(ruta); assert.equal(inicial.status, 200);
    const d = inicial.body.datos;
    configuracion = { base: '10.005', fuente_normativa: 'Valores sintéticos QA, sin norma tarifaria', version: d.config?.version ?? 0, tramos: Object.fromEntries(d.tramos.map((t: any) => [t.clave, t.completo ? '1' : '0.5'])), porcentajes: Object.fromEntries(d.categorias.map((c: any) => [c.codigo, c.codigo === 'NORMAL' ? '0' : '20'])) };
    const guardada = await api(ruta, 0, 'PUT', configuracion); assert.equal(guardada.status, 200, JSON.stringify(guardada.body));
    const importes = guardada.body.datos.calculos.map((c: any) => c.importe);
    assert.ok(importes.includes('10.01')); assert.ok(importes.includes('12.01')); assert.ok(importes.includes('5.00'));
    assert.equal((await api(ruta, 0, 'PUT', configuracion)).status, 409);
    assert.equal((await api(ruta, 1, 'PUT', configuracion)).status, 404);
    assert.equal((await api(ruta, 0, 'PUT', { ...configuracion, version: guardada.body.datos.config.version, tramos: {} })).status, 400);
  });
  it('recupera borrador, serializa dos publicaciones y conserva IDs y snapshots de tarifas', async () => {
    const entrada = { grupo_id: grupo, desde: fecha(8), hasta: fecha(9), bus_ids: [bus], frecuencia_ids: [frecuencia], minutos_cierre: 60 };
    const propuesta = await api('/horarios/planificacion/propuesta', 0, 'POST', entrada);
    assert.equal(propuesta.status, 200, JSON.stringify(propuesta.body)); assert.equal(propuesta.body.datos.conflictos, 0);
    const body = { clave_guardado: randomUUID(), entrada: { ...entrada, version: propuesta.body.datos.version } };
    const guardada = await api('/horarios/planificacion/programaciones', 0, 'POST', body);
    assert.equal(guardada.status, 201, JSON.stringify(guardada.body)); const p = guardada.body.datos;
    assert.equal((await api('/horarios/planificacion/programaciones', 0, 'POST', body)).body.datos.id, p.id);
    assert.equal((await api(`/horarios/planificacion/programaciones/${p.id}`, 1)).status, 404);
    assert.equal((await api(`/horarios/planificacion/programaciones/${p.id}`)).body.datos.estado, 'BORRADOR');
    const publicar = { version: p.version, clave_publicacion: randomUUID() };
    const resultados = await Promise.all([api(`/horarios/planificacion/programaciones/${p.id}/publicar`, 0, 'POST', publicar), api(`/horarios/planificacion/programaciones/${p.id}/publicar`, 0, 'POST', publicar)]);
    assert.ok(resultados.every(r => r.status === 200), JSON.stringify(resultados));
    assert.deepEqual(resultados[0]!.body.datos.viajes, resultados[1]!.body.datos.viajes);
    publicada = resultados[0]!.body.datos; assert.equal(publicada.estado, 'PUBLICADA'); assert.equal(publicada.viajes.length, 2);
    const tarifas = (await pool.query('SELECT importe::text,calculo_snapshot FROM rutaec.tarifas_viaje WHERE viaje_id=$1 ORDER BY origen_orden,destino_orden,categoria', [publicada.viajes[0].viaje_id])).rows;
    assert.ok(tarifas.some(t => t.importe === '10.01')); assert.ok(tarifas.every(t => t.calculo_snapshot?.base === '10.005'));
    await api(`/horarios/tarifas/${frecuencia}`, 0, 'PUT', { ...configuracion, base: '20', version: configuracion.version + 1 });
    assert.deepEqual((await pool.query('SELECT importe::text,calculo_snapshot FROM rutaec.tarifas_viaje WHERE viaje_id=$1 ORDER BY origen_orden,destino_orden,categoria', [publicada.viajes[0].viaje_id])).rows, tarifas);
    assert.equal((await api(`/horarios/planificacion/programaciones/${p.id}`, 0, 'PUT', { ...body, version: publicada.version })).status, 409);
  });
  it('un conflicto de agenda en la última fecha evita una publicación parcial', async () => {
    const entrada = { grupo_id: grupo, desde: fecha(10), hasta: fecha(11), bus_ids: [bus], frecuencia_ids: [frecuencia], minutos_cierre: 60 };
    const propuesta = await api('/horarios/planificacion/propuesta', 0, 'POST', entrada); assert.equal(propuesta.status, 200);
    const g = await api('/horarios/planificacion/programaciones', 0, 'POST', { clave_guardado: randomUUID(), entrada: { ...entrada, version: propuesta.body.datos.version } }); assert.equal(g.status, 201);
    const ultima = propuesta.body.datos.celdas.at(-1);
    const [agenda] = (await pool.query("INSERT INTO rutaec.agenda_bus(cooperativa_id,bus_id,tipo,inicio,fin) VALUES($1,$2,'DESCANSO',$3,$4) RETURNING id", [coop, bus, ultima.salida, ultima.llegada])).rows;
    try {
      const r = await api(`/horarios/planificacion/programaciones/${g.body.datos.id}/publicar`, 0, 'POST', { version: g.body.datos.version, clave_publicacion: randomUUID() });
      assert.equal(r.status, 409);
      assert.equal((await pool.query('SELECT count(*)::int AS n FROM rutaec.programacion_viajes WHERE programacion_id=$1', [g.body.datos.id])).rows[0].n, 0);
      assert.equal((await api(`/horarios/planificacion/programaciones/${g.body.datos.id}`)).body.datos.estado, 'BORRADOR');
    } finally { await pool.query('UPDATE rutaec.agenda_bus SET activa=false WHERE id=$1', [agenda.id]); }
  });
  it('selección patrocinada limita concurrencia y no duplica historial al repetir', async () => {
    const contrato = await api(`/publicidad/cooperativas/${coop}/cupo`, 2, 'PUT', { modalidad: 'LIMITADA', cupo: 1, habilitada: true, desde: fecha(0), hasta: fecha(20), version: 0 });
    assert.equal(contrato.status, 200, JSON.stringify(contrato.body));
    [otraFrecuencia] = (await pool.query("INSERT INTO rutaec.frecuencias(cooperativa_id,ruta_id,resolucion_id,hora_salida,zona_horaria) SELECT cooperativa_id,ruta_id,resolucion_id,'15:30','America/Guayaquil' FROM rutaec.frecuencias WHERE id=$1 RETURNING id", [frecuencia])).rows.map(r => r.id);
    const r = await Promise.all([api(`/publicidad/selecciones/${frecuencia}`, 0, 'PUT', { seleccionada: true }), api(`/publicidad/selecciones/${otraFrecuencia}`, 0, 'PUT', { seleccionada: true })]);
    assert.deepEqual(r.map(x => x.status).sort(), [200, 409], JSON.stringify(r));
    const d = (await api('/publicidad/selecciones')).body.datos; assert.equal(d.seleccionadas, 1);
    const id = d.frecuencias.find((f: any) => f.seleccionada).id;
    assert.equal((await api(`/publicidad/selecciones/${id}`, 0, 'PUT', { seleccionada: true })).status, 200);
    assert.equal((await pool.query('SELECT count(*)::int AS n FROM rutaec.publicidad_selecciones_historial WHERE cooperativa_id=$1', [coop])).rows[0].n, 1);
    assert.equal((await api(`/publicidad/selecciones/${id}`, 1, 'PUT', { seleccionada: false })).status, 404);
    assert.equal((await api(`/publicidad/selecciones/${id}`, 0, 'PUT', { seleccionada: false, cupo: 100 })).status, 400);
  });
});
