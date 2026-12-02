import { test } from 'node:test';
import assert from 'node:assert/strict';
import { esCorreoValido, normalizarCorreo } from '../src/modules/usuarios/correo.validacion.js';

test('acepta cualquier proveedor con la misma regla que el servidor', () => {
  for (const correo of ['persona@gmail.com', 'persona@outlook.com', 'persona@hotmail.es', 'estudiante@uta.edu.ec', 'nombre.apellido@correo.uta.edu.ec', 'usuario+rutaec@gmail.com']) {
    assert.equal(esCorreoValido(correo), true, correo);
  }
});

test('normaliza espacios y mayúsculas', () => {
  assert.equal(normalizarCorreo('  Persona.Uno@Outlook.COM '), 'persona.uno@outlook.com');
});

test('rechaza solo direcciones mal escritas', () => {
  for (const correo of ['sin-arroba.com', 'persona@gmail', 'persona@uta..edu.ec', 'persona@gmail.com.', 'per sona@gmail.com', 'dos@@gmail.com', '']) {
    assert.equal(esCorreoValido(correo), false, correo);
  }
  assert.equal(normalizarCorreo(undefined), null);
});
