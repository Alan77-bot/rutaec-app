import { test } from 'node:test';
import assert from 'node:assert/strict';
import { CLAVES_PRIVADAS, EVENTO_IDENTIDAD, avisarCambioDeIdentidad, limpiarDatosPrivados } from '../src/data/identidad.js';
import { destinoTrasIngresar } from '../src/data/acceso.js';

function almacenFalso(inicial) {
  const datos = new Map(Object.entries(inicial));
  return { datos, removeItem: clave => datos.delete(clave) };
}

test('al cambiar de cuenta se borran el comprador de ventanilla y la cooperativa elegida', () => {
  const almacen = almacenFalso({
    'rutaec:comprador-presencial': '{"documento":"1710034065","nombres":"Pedro"}',
    'rutaec:comprador-ventanilla': 'abc',
    'rutaec:cooperativa-publica': '550e8400-e29b-41d4-a716-446655440000',
    'otra-app:preferencia': 'se conserva',
  });
  limpiarDatosPrivados(almacen);
  assert.deepEqual([...almacen.datos.keys()], ['otra-app:preferencia']);
  assert.ok(CLAVES_PRIVADAS.includes('rutaec:comprador-presencial'));
});

test('la limpieza no falla si el navegador bloquea el almacenamiento', () => {
  assert.doesNotThrow(() => limpiarDatosPrivados({ removeItem() { throw new Error('bloqueado'); } }));
});

test('avisa a los contextos para que reinicien su estado en memoria', () => {
  const recibidos = [];
  avisarCambioDeIdentidad({ dispatchEvent: evento => recibidos.push(evento.type) });
  assert.deepEqual(recibidos, [EVENTO_IDENTIDAD]);
});

test('el login no hereda la página privada de la cuenta anterior', () => {
  assert.equal(destinoTrasIngresar('usuario', '/oficinista'), '/');
  assert.equal(destinoTrasIngresar('usuario', '/cooperativa?seccion=choferes'), '/');
  assert.equal(destinoTrasIngresar('usuario', '//sitio-externo.com'), '/');
  assert.equal(destinoTrasIngresar('usuario', undefined), '/');
  assert.equal(destinoTrasIngresar('usuario', '/mis-viajes'), '/mis-viajes');
  assert.equal(destinoTrasIngresar('usuario', '/comprar/abc?n=2'), '/comprar/abc?n=2');
  assert.equal(destinoTrasIngresar('oficinista', '/mis-viajes'), '/oficinista');
});
