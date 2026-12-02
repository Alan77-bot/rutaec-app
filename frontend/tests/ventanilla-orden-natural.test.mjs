import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

const leer = ruta => readFileSync(new URL(ruta, import.meta.url), 'utf8')

test('ventanilla consulta salidas y precio sin pedir comprador; lo pide al elegir (CC-17)', () => {
  const panel = leer('../src/modules/pagos/PanelVentanilla.jsx')
  // Las salidas se cargan sin exigir un comprador previo.
  assert.doesNotMatch(panel, /if\(!comprador\)return/)
  assert.match(panel, /precio_desde/)
  // Sin comprador, elegir una salida abre el formulario en lugar de navegar.
  assert.match(panel, /function elegirViaje\(v\)\{if\(comprador\)\{irACompra\(v\)\}else\{setElegida\(v\)/)
  // El comprador de una venta anterior no se hereda en la siguiente.
  assert.match(panel, /removeItem\('rutaec:comprador-presencial'\)\},\[\]\)/)
})

test('el precio mostrado en ventanilla lo calcula el servidor, no el navegador', () => {
  const panel = leer('../src/modules/pagos/PanelVentanilla.jsx')
  assert.doesNotMatch(panel, /\*\s*n\b|n\s*\*/)
})
