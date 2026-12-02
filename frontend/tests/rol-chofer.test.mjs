import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cooperativaVisible, esPersonal, inicioPorRol } from '../src/data/acceso.js';
import { navegacionPorRol, enlaceActivo } from '../src/data/navegacion.js';
import { ROLES } from '../src/data/usuarios.js';
import { apartadosGerente } from '../src/data/apartados.js';

const COOP = '550e8400-e29b-41d4-a716-446655440000';

test('el chofer entra directo a su panel y cuenta como personal', () => {
  assert.equal(ROLES.chofer, 'Chofer');
  assert.equal(inicioPorRol('chofer'), '/chofer');
  assert.equal(esPersonal('chofer'), true);
});

test('el chofer ve su panel, abordaje y perfil en el menú', () => {
  const enlaces = navegacionPorRol('chofer').flatMap(g => g.opciones.map(o => o.to));
  assert.deepEqual(enlaces, ['/chofer', '/abordaje', '/perfil']);
  assert.equal(enlaceActivo('/chofer', '/chofer', ''), true);
});

test('la identidad visual es la de su cooperativa y no se puede cambiar desde la URL', () => {
  const sesion = { rol: 'chofer', coopId: COOP };
  assert.equal(cooperativaVisible(sesion, '550e8400-e29b-41d4-a716-446655440001'), COOP);
});

test('el gerente tiene la pestaña de choferes', () => {
  assert.ok(apartadosGerente.some(a => a.id === 'choferes'));
});
