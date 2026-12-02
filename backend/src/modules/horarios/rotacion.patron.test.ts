import { test } from 'node:test';
import assert from 'node:assert/strict';
import { patronDiagonal } from './rotacion.service.js';

test('la rotación reproduce los seis buses y las dos posiciones de parada del ejemplo', () => {
  const buses = ['40', '41', '42', '43', '44', '45'];
  const fechas = Array.from({length: 6}, (_, i) => `2026-12-0${i + 1}`);
  const celdas = patronDiagonal(fechas, buses, ['F1', 'F2', 'F3', 'F4']);
  assert.deepEqual(celdas.filter(c => c.posicion === 0).map(c => c.bus_id), ['40', '45', '44', '43', '42', '41']);
  assert.deepEqual(celdas.filter(c => c.posicion === 4).map(c => c.bus_id), ['44', '43', '42', '41', '40', '45']);
  for (const fecha of fechas) {
    const dia = celdas.filter(c => c.fecha === fecha);
    assert.equal(new Set(dia.map(c => c.bus_id)).size, buses.length);
    assert.equal(dia.filter(c => c.frecuencia_id === null).length, 2);
  }
});

test('la vista de cuatro unidades y cinco días mantiene el ciclo y no duplica buses', () => {
  const buses = ['40', '41', '42', '43'];
  const fechas = Array.from({length: 5}, (_, i) => `2026-12-0${i + 1}`);
  const celdas = patronDiagonal(fechas, buses, ['F1', 'F2']);
  assert.deepEqual(celdas.filter(c => c.bus_id === '40').map(c => c.frecuencia_id), ['F1', 'F2', null, null, 'F1']);
  assert.equal(celdas.length, 20);
  assert.deepEqual(celdas, patronDiagonal(fechas, buses, ['F1', 'F2']));
});
