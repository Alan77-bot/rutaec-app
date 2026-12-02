import {test} from 'node:test';
import assert from 'node:assert/strict';
import {validarCategoria} from './categorias.validacion.js';
const c={codigo:'CAT_0001',nombre:'  Ejecutivo  ',color:'#1d3f68',activa:true,condiciones:'  Aire acondicionado  '};
test('normaliza texto sin modificar el código estable',()=>assert.deepEqual(validarCategoria(c),{...c,nombre:'Ejecutivo',condiciones:'Aire acondicionado'}));
test('rechaza categoría vacía, color inválido y estados no booleanos',()=>{for(const x of [null,{...c,nombre:' '},{...c,color:'red'},{...c,activa:'true'}]) assert.throws(()=>validarCategoria(x));});
test('limita condiciones y rechaza códigos que no se pueden relacionar con tarifas',()=>{assert.throws(()=>validarCategoria({...c,condiciones:'x'.repeat(2001)}));assert.throws(()=>validarCategoria({...c,codigo:'cat con espacios'}));});
