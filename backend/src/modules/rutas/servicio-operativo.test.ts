import assert from 'node:assert/strict';
import { afterEach, test } from 'node:test';
import { prisma } from '../../lib/prisma.js';
import { guardarServicioOperativo, eliminarRegistroSinUso } from './servicio-operativo.service.js';
import { listarFrecuencias } from '../horarios/horarios.service.js';

const COOP = '550e8400-e29b-41d4-a716-446655440000';
const OTRA = '550e8400-e29b-41d4-a716-446655440001';
const ORIGEN = '550e8400-e29b-41d4-a716-446655440002';
const DESTINO = '550e8400-e29b-41d4-a716-446655440003';
const RUTA = '550e8400-e29b-41d4-a716-446655440004';
const RESOLUCION = '550e8400-e29b-41d4-a716-446655440005';
const FRECUENCIA = '550e8400-e29b-41d4-a716-446655440006';
const actor = { rol: 'cooperativa', coopId: COOP };
const cuerpo = () => ({
  ruta: { nombre: 'Ambato – Latacunga', paradas: [
    { terminal_id: ORIGEN, minutos_desde_origen: 0, permite_subida: true, permite_bajada: true },
    { terminal_id: DESTINO, minutos_desde_origen: 120, permite_subida: true, permite_bajada: true },
  ] },
  frecuencia: { codigo: 'AMB-LAT-2330', resolucion_id: RESOLUCION, hora_salida: '23:30', dias: [5, 1] },
});
const originalTransaction = prisma.$transaction;
function restaurar() { prisma.$transaction = originalTransaction; }
afterEach(restaurar);

// Doble transaccional: comprueba que todas las operaciones usan el cliente de la
// misma transacción. La persistencia real/rollback de PostgreSQL se verifica en QA.
function base({ rutaCoop = COOP, frecuenciaCoop = COOP, resolucionValida = true, fallaDias = false, enUso = false } = {}) {
  const escrituras: string[] = [];
  const paradas = cuerpo().ruta.paradas;
  const tx = {
    terminales: { findMany: async () => [{ id: ORIGEN, ciudad_id: COOP }, { id: DESTINO, ciudad_id: OTRA }] },
    rutas: {
      findUnique: async () => ({ id: RUTA, cooperativa_id: rutaCoop, paradas_ruta: paradas }),
      findFirst: async ({ where }: { where: { cooperativa_id: string } }) => { assert.equal(where.cooperativa_id, COOP); return { activa: true }; },
      create: async ({ data }: { data: { cooperativa_id: string; paradas_ruta: { create: unknown[] } } }) => {
        assert.equal(data.cooperativa_id, COOP); assert.equal(data.paradas_ruta.create.length, 2); escrituras.push('ruta'); return { id: RUTA };
      },
      update: async () => { escrituras.push('nombre'); return { id: RUTA }; },
    },
    paradas_ruta: {
      deleteMany: async () => { escrituras.push('borrar-paradas'); },
      createMany: async () => { escrituras.push('paradas'); },
    },
    resoluciones: { findFirst: async ({ where }: { where: { cooperativa_id: string } }) => {
      assert.equal(where.cooperativa_id, COOP);
      return resolucionValida ? { vigente_desde: new Date('2020-01-01'), vigente_hasta: null } : null;
    } },
    frecuencias: {
      findUnique: async () => ({ cooperativa_id: frecuenciaCoop, ruta_id: RUTA }),
      count: async () => enUso ? 1 : 0,
      create: async ({ data }: { data: { ruta_id: string; cooperativa_id: string; hora_salida: Date } }) => {
        assert.equal(data.ruta_id, RUTA); assert.equal(data.cooperativa_id, COOP);
        assert.equal(data.hora_salida.toISOString(), '1970-01-01T23:30:00.000Z');
        escrituras.push('frecuencia'); return { id: FRECUENCIA };
      },
      update: async () => { escrituras.push('editar-frecuencia'); return { id: FRECUENCIA }; },
    },
    dias_frecuencia: {
      deleteMany: async () => { escrituras.push('borrar-dias'); },
      createMany: async ({ data }: { data: { dia_iso: number }[] }) => {
        assert.deepEqual(data.map(d => d.dia_iso), [1, 5]);
        if (fallaDias) throw new Error('Fallo al persistir días');
        escrituras.push('dias');
      },
    },
  };
  let confirmadas: string[] = [];
  prisma.$transaction = (async (trabajo: (cliente: unknown) => Promise<unknown>, opciones: { isolationLevel: string }) => {
    assert.equal(opciones.isolationLevel, 'Serializable');
    const resultado = await trabajo(tx);
    confirmadas = [...escrituras];
    return resultado;
  }) as typeof prisma.$transaction;
  return { escrituras, confirmadas: () => confirmadas };
}

test('crea ruta, frecuencia y días con el cliente de una sola transacción', async () => {
  const db = base();
  const entrada = { ...cuerpo(), cooperativa_id: OTRA };
  assert.deepEqual(await guardarServicioOperativo(entrada, actor), { ruta_id: RUTA, frecuencia_id: FRECUENCIA });
  assert.deepEqual(db.confirmadas(), ['ruta', 'frecuencia', 'dias']);
});
test('una resolución ajena o inexistente aborta la transacción tras crear el recorrido', async () => {
  const db = base({ resolucionValida: false });
  await assert.rejects(guardarServicioOperativo(cuerpo(), actor), { estado: 400 });
  assert.deepEqual(db.escrituras, ['ruta']);
  assert.deepEqual(db.confirmadas(), []);
});
test('un fallo de persistencia de días no confirma ni ruta ni frecuencia', async () => {
  const db = base({ fallaDias: true });
  await assert.rejects(guardarServicioOperativo(cuerpo(), actor), /Fallo al persistir días/);
  assert.deepEqual(db.confirmadas(), []);
});
test('rechaza formatos y días inválidos antes de iniciar escrituras', async () => {
  for (const cambio of [{ dias: [] }, { dias: [1, 1] }, { hora_salida: '25:00' }]) {
    const entrada = cuerpo(); Object.assign(entrada.frecuencia, cambio);
    await assert.rejects(guardarServicioOperativo(entrada, actor), { estado: 400 });
  }
});
test('rechaza terminales repetidas y minutos desordenados sin escribir', async () => {
  const db = base();
  for (const parada of [{ terminal_id: ORIGEN, minutos_desde_origen: 120 }, { terminal_id: DESTINO, minutos_desde_origen: 0 }]) {
    const entrada = cuerpo(); Object.assign(entrada.ruta.paradas[1]!, parada);
    await assert.rejects(guardarServicioOperativo(entrada, actor), { estado: 400 });
  }
  assert.deepEqual(db.escrituras, []);
});
test('deniega otros roles y cuentas sin cooperativa', async () => {
  for (const rol of ['admin', 'oficinista', 'usuario']) await assert.rejects(guardarServicioOperativo(cuerpo(), { rol, coopId: COOP }), { estado: 403 });
  await assert.rejects(guardarServicioOperativo(cuerpo(), { rol: 'cooperativa', coopId: null }), { estado: 403 });
});
test('el listado de la pantalla unificada filtra la cooperativa en la consulta de base', async () => {
  const original = prisma.frecuencias.findMany;
  prisma.frecuencias.findMany = (async (consulta: { where: { cooperativa_id: string } }) => {
    assert.deepEqual(consulta.where, { cooperativa_id: COOP }); return [];
  }) as unknown as typeof original;
  try { assert.deepEqual(await listarFrecuencias(undefined, COOP), []); }
  finally { prisma.frecuencias.findMany = original; }
});
test('deniega rutas y frecuencias de otra cooperativa sin escribir', async () => {
  let db = base({ rutaCoop: OTRA });
  await assert.rejects(guardarServicioOperativo({ ...cuerpo(), ruta_id: RUTA }, actor), { estado: 403 });
  assert.deepEqual(db.escrituras, []);
  restaurar();
  db = base({ frecuenciaCoop: OTRA });
  await assert.rejects(guardarServicioOperativo({ ...cuerpo(), ruta_id: RUTA }, actor, FRECUENCIA), { estado: 403 });
  assert.deepEqual(db.escrituras, []);
});
test('conserva paradas utilizadas al editar el horario y el nombre', async () => {
  const db = base({ enUso: true });
  await guardarServicioOperativo({ ...cuerpo(), ruta_id: RUTA }, actor, FRECUENCIA);
  assert.deepEqual(db.confirmadas(), ['nombre', 'editar-frecuencia', 'borrar-dias', 'dias']);
});
test('rechaza cambiar el recorrido utilizado o sustituir la ruta de una frecuencia', async () => {
  const db = base({ enUso: true });
  const entrada = { ...cuerpo(), ruta_id: RUTA };
  entrada.ruta.paradas[1]!.minutos_desde_origen = 90;
  await assert.rejects(guardarServicioOperativo(entrada, actor, FRECUENCIA), { estado: 409 });
  await assert.rejects(guardarServicioOperativo({ ...cuerpo(), ruta_id: OTRA }, actor, FRECUENCIA), { estado: 409 });
  assert.deepEqual(db.escrituras, []);
});
test('una frecuencia con viajes nunca elimina sus días ni su histórico', async () => {
  let escrituras = 0;
  prisma.$transaction = (async (trabajo: (tx: unknown) => Promise<unknown>) => trabajo({
    frecuencias: { findUnique: async () => ({ cooperativa_id: COOP }), delete: async () => { escrituras++; } },
    viajes: { count: async () => 1 },
    dias_frecuencia: { deleteMany: async () => { escrituras++; } },
  })) as typeof prisma.$transaction;
  await assert.rejects(eliminarRegistroSinUso('frecuencia', FRECUENCIA, actor), { estado: 409 });
  assert.equal(escrituras, 0);
});
