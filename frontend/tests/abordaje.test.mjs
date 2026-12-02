import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

const leer = ruta => readFileSync(new URL(ruta, import.meta.url), 'utf8')

test('el escáner exige viaje, distingue la falta de conexión y ofrece código manual (CC-19)', () => {
  const pantalla = leer('../src/modules/boletos/Abordaje.jsx')
  assert.match(pantalla, /boletosService\.abordar\(texto, viajeId\)/)
  assert.match(pantalla, /e\.estado === 0/)
  assert.match(pantalla, /Confirmar código/)
  assert.match(pantalla, /permiso denegado/)
  const rutas = leer('../src/ViajaYaRoutes.jsx')
  assert.match(rutas, /path="\/abordaje"[^]*?roles=\{\["oficinista", "cooperativa", "admin", "chofer"\]\}/)
})
