import {test} from 'node:test';
import assert from 'node:assert/strict';
import {contieneContacto,comentarioPublico} from './comentario.js';
test('rechaza correos, teléfonos espaciados y documentos explícitos',()=>{for(const t of ['escribe a ana@example.edu.ec','llama +593 99 123 4567','cédula: 1234567890','pasaporte AB123456'])assert.equal(contieneContacto(t),true,t);});
test('admite experiencia sin contacto y conserva texto como texto plano',()=>{for(const t of ['','Buen viaje de 3 horas, asiento 24','<b>Excelente</b>'])assert.equal(contieneContacto(t),false);});
test('el lector público retira contacto antiguo sin alterar el texto fuente',()=>{const t='Mi correo: ana@example.com';assert.notEqual(comentarioPublico(t),t);assert.equal(comentarioPublico('Buen servicio'),'Buen servicio');});
