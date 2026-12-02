import { test } from 'node:test';
import assert from 'node:assert/strict';
import { MAXIMO_PASAJEROS, ajustarSeleccion, armarPasajeros, conservarDatosReserva, leerCantidad } from '../src/modules/reservas/compra.pasajeros.js';

test('la cantidad siempre queda entre 1 y el máximo del servidor', () => {
  assert.equal(MAXIMO_PASAJEROS, 10);
  assert.equal(leerCantidad('2'), 2);
  assert.equal(leerCantidad('0'), 1);
  assert.equal(leerCantidad('-3'), 1);
  assert.equal(leerCantidad('50'), 10);
  assert.equal(leerCantidad('2.7'), 2);
  assert.equal(leerCantidad('abc'), 1);
  assert.equal(leerCantidad(null), 1);
});

test('al bajar la cantidad se conservan los primeros asientos', () => {
  assert.deepEqual(ajustarSeleccion(['1A', '1B', '2A'], 2), ['1A', '1B']);
  assert.deepEqual(ajustarSeleccion(['1A'], 3), ['1A']);
});

test('al volver a elegir asientos no se pierden los datos ya escritos', () => {
  const crear = (asientoId) => ({ asientoId, nombre: '', cedula: '', asiento: asientoId, categoria: 'NORMAL', precio: 3.5 });
  const previos = [{ asientoId: 'a1', nombre: 'Carla Ruiz', cedula: '1710034065', asiento: 'a1', categoria: 'NORMAL', precio: 3 }];
  const nuevos = armarPasajeros(['a1', 'a2'], previos, crear);
  assert.equal(nuevos[0].nombre, 'Carla Ruiz');
  assert.equal(nuevos[0].precio, 3.5, 'el precio se toma fresco del servidor');
  assert.equal(nuevos[1].nombre, '');
});

test('al volver se refrescan la categoría del asiento, su nombre y sus condiciones', () => {
  const crear = (asientoId) => ({ asientoId, nombre: '', asiento: '3A', categoria: 'CAT_0001', categoria_nombre: 'Ejecutivo', categoria_condiciones: 'Incluye manta', precio: 5 });
  const previos = [{ asientoId: 'a1', nombre: 'Carla Ruiz', asiento: '3A', categoria: 'NORMAL', categoria_nombre: 'Normal', categoria_condiciones: null, precio: 3 }];
  const [p] = armarPasajeros(['a1'], previos, crear);
  assert.equal(p.nombre, 'Carla Ruiz', 'lo escrito se conserva');
  assert.equal(p.categoria, 'CAT_0001');
  assert.equal(p.categoria_nombre, 'Ejecutivo');
  assert.equal(p.categoria_condiciones, 'Incluye manta');
  assert.equal(p.precio, 5);
});

test('la confirmación conserva la fecha de nacimiento pero toma los nombres corregidos', () => {
  const crear = (p) => ({ asientoId: p.asientoId, nombres: p.nombre, tipoDocumento: 'CEDULA', paisDocumento: 'EC', fechaNacimiento: '', validacionId: '', politicaId: '', documentoVerificado: false });
  const previos = [{ asientoId: 'a1', nombres: 'Carla', tipoDocumento: 'CEDULA', paisDocumento: 'EC', fechaNacimiento: '1995-04-10', validacionId: 'v1', politicaId: '', documentoVerificado: false }];
  const [dato] = conservarDatosReserva([{ asientoId: 'a1', nombre: 'Carla María' }], previos, crear);
  assert.equal(dato.nombres, 'Carla María');
  assert.equal(dato.fechaNacimiento, '1995-04-10');
  assert.equal(dato.validacionId, 'v1');
  assert.equal(conservarDatosReserva([{ asientoId: 'a9', nombre: 'Nuevo' }], previos, crear)[0].fechaNacimiento, '');
});

test('cambiar de documento en el mismo asiento elimina los descuentos y verificación anteriores', () => {
  const crear = p => ({ asientoId: p.asientoId, documento: p.documento, tipoDocumento: 'CEDULA', paisDocumento: 'EC', fechaNacimiento: '', validacionId: '', politicaId: '', documentoVerificado: false });
  const previos = [{ ...crear({ asientoId: 'a1', documento: '1111111111' }), fechaNacimiento: '1950-01-01', validacionId: 'validacion-anterior', politicaId: 'politica-anterior', documentoVerificado: true }];
  const [dato] = conservarDatosReserva([{ asientoId: 'a1', documento: '2222222222' }], previos, crear);
  assert.equal(dato.documento, '2222222222');
  assert.equal(dato.fechaNacimiento, '');
  assert.equal(dato.validacionId, '');
  assert.equal(dato.politicaId, '');
  assert.equal(dato.documentoVerificado, false);
});
