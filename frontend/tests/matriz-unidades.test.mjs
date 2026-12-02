import { test, after } from 'node:test'
import assert from 'node:assert/strict'
import { createServer } from 'vite'
import react from '@vitejs/plugin-react'
import { matrizPorUnidad, desplazarFecha } from '../src/modules/horarios/matriz.unidades.js'

const fechas = ['2026-12-01', '2026-12-02']
const bus = (id, numero_unidad) => ({ id, numero_unidad, placa: `ABC-${numero_unidad}` })
const viaje = (id, unidad = '40', extra = {}) => ({ bus_id: `b${unidad}`, unidad, placa: `ABC-${unidad}`, viaje_id: id, salida: '07:00', llegada: '09:00', estado: 'PUBLICADO', ...extra })
const fila = (id, tipo, dia1 = [], dia2 = []) => ({ id, tipo, codigo: id, ruta: 'Ambato → Cuenca', resolucion: 'ANT-QA', celdas: { [fechas[0]]: dia1, [fechas[1]]: dia2 } })
const datos = filas => ({ grupo: { nombre: 'Provincial' }, fechas, buses: [bus('b40', '40'), bus('b5', '5')], filas })

test('transpone viajes por bus y conserva todos los turnos del mismo día', () => {
  const d = datos([fila('F1', 'FRECUENCIA', [viaje('v1')]), fila('F2', 'FRECUENCIA', [viaje('v2', '40', { salida: '15:00' })])])
  const antes = JSON.stringify(d)
  const resultado = matrizPorUnidad(d)
  assert.deepEqual(resultado.map(b => b.numero_unidad), ['5', '40'])
  assert.deepEqual(resultado[1].celdas[fechas[0]].map(c => c.viaje_id), ['v1', 'v2'])
  assert.equal(resultado[1].celdas[fechas[0]][0].resolucion, 'ANT-QA')
  assert.equal(JSON.stringify(d), antes, 'consultar la vista no debe modificar las asignaciones')
})

test('un bus cambiado de grupo sigue visible en su viaje histórico nocturno', () => {
  const d = datos([fila('F1', 'FRECUENCIA', [viaje('noche', '41', { salida: '23:30', llegada: '01:30 (+1 día)' })], [viaje('noche', '41', { salida: '23:30', llegada: '01:30 (+1 día)', continua: true })])])
  const b = matrizPorUnidad(d).find(b => b.id === 'b41')
  assert.equal(b.historico, true)
  assert.equal(b.celdas[fechas[1]][0].continua, true)
  assert.equal(b.celdas[fechas[0]][0].viaje_id, b.celdas[fechas[1]][0].viaje_id)
})

test('dos bloqueos parciales del mismo día se conservan y un día libre no se convierte en descanso', () => {
  const bloque = id => ({ bus_id: 'b40', unidad: '40', placa: 'ABC-40', agenda_id: id, estado: 'DESCANSO' })
  const resultado = matrizPorUnidad(datos([fila('D1', 'DESCANSO', [bloque('a1')]), fila('D2', 'DESCANSO', [bloque('a2')])]))
  assert.deepEqual(resultado.find(b => b.id === 'b40').celdas[fechas[0]].map(c => c.agenda_id), ['a1', 'a2'])
  assert.equal(resultado.find(b => b.id === 'b40').celdas[fechas[1]][0].tipo, 'SIN_ASIGNACION')
  assert.equal(desplazarFecha('2026-12-31', 1), '2027-01-01')
  assert.equal(desplazarFecha('2026-12-01', -1), '2026-11-30')
})

let estado = '', seleccion, desplazamiento
globalThis.matrizHooks = { useState: () => [estado, valor => { estado = valor }] }
const server = await createServer({ configFile: false, server: { middlewareMode: true, hmr: false }, plugins: [
  { name: 'matriz-hooks', enforce: 'pre', transform(code, id) { if (id.endsWith('/MatrizUnidades.jsx')) return code.replace("from 'react'", "from 'virtual:matriz-hooks'") }, resolveId(id) { if (id === 'virtual:matriz-hooks') return '\0matriz-hooks' }, load(id) { if (id === '\0matriz-hooks') return 'export const {useState} = globalThis.matrizHooks' } }, react(),
] })
const { default: Matriz } = await server.ssrLoadModule('/src/modules/horarios/MatrizUnidades.jsx')
after(async () => { delete globalThis.matrizHooks; await server.close() })
const nodes = t => Array.isArray(t) ? t.flatMap(nodes) : t?.props ? [t, ...nodes(t.props.children)] : []
const render = () => Matriz({ datos: datos([fila('F1', 'FRECUENCIA', [viaje('v1')])]), onSeleccionar: c => { seleccion = c }, onDesplazar: d => { desplazamiento = d } })

test('las tarjetas abren el turno correcto y la navegación desplaza el periodo completo', () => {
  estado = ''
  nodes(render()).find(n => n.type === 'button' && n.props.className?.startsWith('hoja-turno ')).props.onClick()
  assert.equal(seleccion.viaje_id, 'v1')
  nodes(render()).find(n => n.props['aria-label'] === 'Periodo siguiente').props.onClick()
  assert.equal(desplazamiento, 2)
  nodes(render()).find(n => n.type === 'input').props.onChange({ target: { value: 'ABC-40' } })
  assert.equal(nodes(render()).filter(n => n.type === 'th' && n.props.scope === 'row').length, 1)
  estado = 'no existe'
  assert.equal(nodes(render()).filter(n => n.type === 'th' && n.props.scope === 'row').length, 0)
})
