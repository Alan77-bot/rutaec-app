import { test } from 'node:test';
import assert from 'node:assert/strict';
import { colorCooperativa, diaIso, enlaceBusqueda, fechaParaBuscar, normalizarDestacadas, resumenDias } from '../src/modules/publicidad/destacadas.reglas.js';

// Misma forma que la respuesta de PUB-04 (docs/api/publicidad.md), con datos ficticios.
const coop = { id: 'c1', nombre: 'Cooperativa Andina', logo: null };
const ejemplo = {
  datos: [
    { frecuenciaId: 'f1', codigo: 'FR-07', horaSalida: '07:30', diasOperacion: [5, 1, 2, 3, 4, 4], origen: 'Quito', destino: 'Riobamba', ruta: 'Quito - Riobamba', etiqueta: 'Publicidad', cooperativa: coop },
    { frecuenciaId: 'f1', codigo: 'FR-07', horaSalida: '07:30', diasOperacion: [1], origen: 'Quito', destino: 'Riobamba', etiqueta: 'Publicidad', cooperativa: coop },
    { frecuenciaId: 'f2', origen: 'Quito', destino: 'Quito', cooperativa: coop },
    { frecuenciaId: 'f3', origen: 'Ambato', destino: 'Loja', cooperativa: { nombre: '' } },
    { frecuenciaId: 'f4', codigo: 'X', horaSalida: '25:99', diasOperacion: [0, 8, 6], origen: 'Ambato', destino: 'Quito', cooperativa: { id: 'c2', nombre: 'Trans Sierra' } },
  ],
  generadoEn: '2026-12-01T15:00:00.000Z',
};

test('deja una tarjeta por frecuencia y descarta datos incompletos', () => {
  const lista = normalizarDestacadas(ejemplo);
  assert.deepEqual(lista.map(d => d.frecuenciaId), ['f1', 'f4'], 'sin duplicar, sin origen = destino y con cooperativa');
  assert.deepEqual(lista[0].dias, [1, 2, 3, 4, 5]);
  assert.equal(lista[1].horaSalida, '', 'una hora inválida no se muestra');
  assert.deepEqual(lista[1].dias, [6]);
  assert.equal(lista[0].etiqueta, 'Publicidad');
  assert.equal(lista[1].etiqueta, 'Publicidad', 'sin etiqueta se usa Publicidad');
});

test('el color sale de las cooperativas de la portada', () => {
  const cooperativas = [{ id: 'c1', color: '#7A1F2B' }, { id: 'c2', color: 'rojo' }];
  assert.equal(colorCooperativa('c1', cooperativas), '#7A1F2B');
  assert.equal(colorCooperativa('c2', cooperativas), '#1b3f68', 'un color inválido usa el color base');
  assert.equal(colorCooperativa('c9', cooperativas), '#1b3f68');
  assert.equal(colorCooperativa('c1', undefined), '#1b3f68');
});

test('una respuesta vacía o rota no rompe la portada', () => {
  assert.deepEqual(normalizarDestacadas(undefined), []);
  assert.deepEqual(normalizarDestacadas({ datos: 'x' }), []);
  assert.deepEqual(normalizarDestacadas({ datos: [], generadoEn: '2026-12-01T15:00:00.000Z' }), []);
  assert.deepEqual(normalizarDestacadas({ error: 'No se pudo cargar la publicidad.' }), []);
});

test('conserva el orden que entrega el servidor', () => {
  const lista = normalizarDestacadas({ datos: [
    { frecuenciaId: 'b', origen: 'A', destino: 'B', cooperativa: { nombre: 'Zeta' } },
    { frecuenciaId: 'a', origen: 'A', destino: 'B', cooperativa: { nombre: 'Alfa' } },
  ] });
  assert.deepEqual(lista.map(d => d.cooperativa.nombre), ['Zeta', 'Alfa']);
});

test('resume los días de operación', () => {
  assert.equal(resumenDias([1, 2, 3, 4, 5, 6, 7]), 'Todos los días');
  assert.equal(resumenDias([]), 'Todos los días');
  assert.equal(resumenDias([1, 2, 3, 4, 5]), 'Lun a Vie');
  assert.equal(resumenDias([6, 7]), 'Sáb y Dom');
  assert.equal(resumenDias([1, 3, 5]), 'Lun, Mié, Vie');
});

test('elige la fecha de búsqueda: la elegida si opera, si no el próximo día que opera', () => {
  // 2026-12-04 es viernes (5) y 2026-12-05 es sábado (6).
  assert.equal(diaIso('2026-12-04'), 5);
  assert.equal(diaIso('2026-12-06'), 7);
  assert.deepEqual(fechaParaBuscar('2026-12-04', [1, 2, 3, 4, 5], '2026-12-01'), { fecha: '2026-12-04', cambiada: false });
  assert.deepEqual(fechaParaBuscar('2026-12-05', [1, 2, 3, 4, 5], '2026-12-01'), { fecha: '2026-12-07', cambiada: true });
  assert.deepEqual(fechaParaBuscar('2026-11-20', [], '2026-12-01'), { fecha: '2026-12-01', cambiada: true }, 'nunca una fecha pasada');
});

test('el enlace lleva a la búsqueda del mismo recorrido', () => {
  const [d] = normalizarDestacadas(ejemplo);
  const url = new URL(enlaceBusqueda(d, '2026-12-04', '3'), 'http://x');
  assert.equal(url.pathname, '/buscar');
  assert.equal(url.searchParams.get('origen'), 'Quito');
  assert.equal(url.searchParams.get('destino'), 'Riobamba');
  assert.equal(url.searchParams.get('fecha'), '2026-12-04');
  assert.equal(url.searchParams.get('n'), '3');
  assert.equal(new URL(enlaceBusqueda(d, '2026-12-04', 'abc'), 'http://x').searchParams.get('n'), '1');
});
