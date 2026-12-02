import assert from 'node:assert/strict';
import { after, before, describe, it } from 'node:test';
import { randomUUID } from 'node:crypto';
import { Pool } from 'pg';
import { guardarServicioOperativo, eliminarRegistroSinUso } from './servicio-operativo.service.js';
import { prisma } from '../../lib/prisma.js';

describe('CDCA-34: persistencia y rollback en PostgreSQL', { skip: process.env.RUTAEC_TEST_DB !== '1' }, () => {
  const coops = [randomUUID(), randomUUID()];
  const resoluciones = [randomUUID(), randomUUID()];
  let pool: Pool;
  const terminales = [randomUUID(), randomUUID()];
  before(async () => {
    const url = new URL(process.env.DATABASE_URL || '');
    assert.ok(['localhost', '127.0.0.1'].includes(url.hostname), 'Solo PostgreSQL local de pruebas');
    assert.match(url.pathname, /(?:_ci|_cdca34_pruebas)$/, 'No ejecutar sobre la base de trabajo');
    pool = new Pool({ connectionString: url.toString() });
    const catalogo = await pool.query('SELECT id FROM rutaec.ciudades ORDER BY id LIMIT 2');
    assert.equal(catalogo.rows.length, 2, 'Inicializar el catálogo de ciudades');
    for (let i = 0; i < 2; i++) {
      await pool.query('INSERT INTO rutaec.terminales(id,ciudad_id,nombre,direccion) VALUES($1,$2,$3,$4)', [terminales[i], catalogo.rows[i].id, `QA CC01 ${terminales[i]}`, 'Terminal sintética de prueba']);
      await pool.query("INSERT INTO rutaec.cooperativas(id,ruc,razon_social,nombre_comercial,correo,telefono,direccion) VALUES($1,$2,'QA CC01','QA CC01',$3,'0000000000','Pruebas aisladas')", [coops[i], String(BigInt('0x' + coops[i]!.replaceAll('-', '').slice(0, 10))).padStart(13, '0'), `qa-${coops[i]}@example.invalid`]);
      await pool.query("INSERT INTO rutaec.resoluciones(id,cooperativa_id,numero,autoridad,fecha_emision,vigente_desde) VALUES($1,$2,$3,'QA',CURRENT_DATE,CURRENT_DATE)", [resoluciones[i], coops[i], `QA-${resoluciones[i]}`]);
    }
  });
  after(async () => {
    if (pool) {
      // Exclusivamente registros sintéticos identificados por los UUID de esta ejecución.
      await pool.query('DELETE FROM rutaec.dias_frecuencia WHERE frecuencia_id IN (SELECT id FROM rutaec.frecuencias WHERE cooperativa_id=ANY($1::uuid[]))', [coops]);
      await pool.query('DELETE FROM rutaec.frecuencias WHERE cooperativa_id=ANY($1::uuid[])', [coops]);
      await pool.query('DELETE FROM rutaec.paradas_ruta WHERE ruta_id IN (SELECT id FROM rutaec.rutas WHERE cooperativa_id=ANY($1::uuid[]))', [coops]);
      await pool.query('DELETE FROM rutaec.rutas WHERE cooperativa_id=ANY($1::uuid[])', [coops]);
      await pool.query('DELETE FROM rutaec.resoluciones WHERE id=ANY($1::uuid[])', [resoluciones]);
      // El catálogo crea NORMAL/VIP automáticamente al insertar cada cooperativa.
      // Retirar solo los de estos fixtures antes de eliminar sus cooperativas QA.
      if ((await pool.query("SELECT to_regclass('rutaec.categorias_asiento') AS tabla")).rows[0].tabla) {
        await pool.query('DELETE FROM rutaec.categorias_asiento WHERE cooperativa_id=ANY($1::uuid[])', [coops]);
      }
      await pool.query('DELETE FROM rutaec.cooperativas WHERE id=ANY($1::uuid[])', [coops]);
      await pool.query('DELETE FROM rutaec.terminales WHERE id=ANY($1::uuid[])', [terminales]);
      await pool.end();
    }
    await prisma.$disconnect();
  });
  const actor = () => ({ rol: 'cooperativa', coopId: coops[0]! });
  const entrada = (nombre = randomUUID()) => ({
    ruta: { nombre, paradas: [{ terminal_id: terminales[0], minutos_desde_origen: 0 }, { terminal_id: terminales[1], minutos_desde_origen: 120 }] },
    frecuencia: { codigo: nombre.slice(0, 30), resolucion_id: resoluciones[0], hora_salida: '23:30', dias: [1, 5] },
  });
  it('persiste una alta y sus días, conserva IDs de paradas al editar, y rechaza cambios del recorrido usado', async () => {
    const cuerpo = entrada();
    const resultado = await guardarServicioOperativo(cuerpo, actor());
    const antes = await pool.query('SELECT ruta_id, orden, terminal_id, minutos_desde_origen FROM rutaec.paradas_ruta WHERE ruta_id=$1 ORDER BY orden', [resultado.ruta_id]);
    assert.equal(antes.rowCount, 2);
    assert.equal((await pool.query('SELECT 1 FROM rutaec.dias_frecuencia WHERE frecuencia_id=$1', [resultado.frecuencia_id])).rowCount, 2);
    cuerpo.frecuencia.hora_salida = '22:30';
    await guardarServicioOperativo({ ...cuerpo, ruta_id: resultado.ruta_id }, actor(), resultado.frecuencia_id);
    assert.deepEqual((await pool.query('SELECT ruta_id, orden, terminal_id, minutos_desde_origen FROM rutaec.paradas_ruta WHERE ruta_id=$1 ORDER BY orden', [resultado.ruta_id])).rows, antes.rows);
    cuerpo.ruta.paradas[1]!.minutos_desde_origen = 90;
    await assert.rejects(guardarServicioOperativo({ ...cuerpo, ruta_id: resultado.ruta_id }, actor(), resultado.frecuencia_id), { estado: 409 });
  });
  it('revierte una ruta recién creada cuando la resolución pertenece a otra cooperativa', async () => {
    const cuerpo = entrada(); cuerpo.frecuencia.resolucion_id = resoluciones[1];
    await assert.rejects(guardarServicioOperativo(cuerpo, actor()), { estado: 400 });
    assert.equal((await pool.query('SELECT 1 FROM rutaec.rutas WHERE nombre=$1 AND cooperativa_id=$2', [cuerpo.ruta.nombre, coops[0]])).rowCount, 0);
  });
  it('CDCA-35: el cliente no impone el código y la edición lo conserva', async () => {
    const cuerpo = entrada(); cuerpo.frecuencia.codigo = 'IMPUESTO';
    const primero = await guardarServicioOperativo(cuerpo, actor());
    const codigo = (await pool.query('SELECT codigo FROM rutaec.frecuencias WHERE id=$1', [primero.frecuencia_id])).rows[0].codigo;
    assert.match(codigo, /^FRE-\d{6,}$/);
    cuerpo.frecuencia.codigo = 'CAMBIADO';
    await guardarServicioOperativo({ ...cuerpo, ruta_id: primero.ruta_id }, actor(), primero.frecuencia_id);
    assert.equal((await pool.query('SELECT codigo FROM rutaec.frecuencias WHERE id=$1', [primero.frecuencia_id])).rows[0].codigo, codigo);
    await assert.rejects(pool.query('UPDATE rutaec.frecuencias SET codigo=$1 WHERE id=$2', ['CAMBIADO', primero.frecuencia_id]), { code: '23514' });
  });
  it('CDCA-35: dos altas simultáneas generan códigos distintos en PostgreSQL', async () => {
    const resultados = await Promise.all([guardarServicioOperativo(entrada(), actor()), guardarServicioOperativo(entrada(), { rol: 'cooperativa', coopId: coops[0]! })]);
    const codigos = (await pool.query('SELECT codigo FROM rutaec.frecuencias WHERE id=ANY($1::uuid[])', [resultados.map(r => r.frecuencia_id)])).rows.map(r => r.codigo);
    assert.equal(new Set(codigos).size, 2);
    assert.ok(codigos.every(c => /^FRE-\d{6,}$/.test(c)));
  });
  it('CDCA-35: el contador consumido en una transacción revertida no se reutiliza', async () => {
    const cliente = await pool.connect();
    let consumido: bigint;
    try {
      await cliente.query('BEGIN');
      consumido = BigInt((await cliente.query("SELECT nextval('rutaec.frecuencia_codigo_seq') AS numero")).rows[0].numero);
      await cliente.query('ROLLBACK');
    } finally { cliente.release(); }
    const siguiente = BigInt((await pool.query("SELECT nextval('rutaec.frecuencia_codigo_seq') AS numero")).rows[0].numero);
    assert.ok(siguiente > consumido!);
  });
  it('elimina frecuencia sin viajes y después su ruta; impide borrar una ruta con frecuencias y registros ajenos', async () => {
    const resultado = await guardarServicioOperativo(entrada(), actor());
    await assert.rejects(eliminarRegistroSinUso('ruta', resultado.ruta_id, actor()), { estado: 409 });
    await assert.rejects(eliminarRegistroSinUso('frecuencia', resultado.frecuencia_id, { rol: 'cooperativa', coopId: coops[1]! }), { estado: 403 });
    await eliminarRegistroSinUso('frecuencia', resultado.frecuencia_id, actor());
    assert.equal((await pool.query('SELECT 1 FROM rutaec.dias_frecuencia WHERE frecuencia_id=$1', [resultado.frecuencia_id])).rowCount, 0);
    await eliminarRegistroSinUso('ruta', resultado.ruta_id, actor());
    assert.equal((await pool.query('SELECT 1 FROM rutaec.rutas WHERE id=$1', [resultado.ruta_id])).rowCount, 0);
    assert.equal((await pool.query('SELECT 1 FROM rutaec.paradas_ruta WHERE ruta_id=$1', [resultado.ruta_id])).rowCount, 0);
  });
});
