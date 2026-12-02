import { test, after } from 'node:test'
import assert from 'node:assert/strict'
import { createServer } from 'vite'
import react from '@vitejs/plugin-react'
import { propuestaPorUnidad } from '../src/modules/horarios/rotacion.unidades.js'

const fechas = ['2026-12-01', '2026-12-02']
const buses = [40, 41, 45].map(n => ({ id: `b${n}`, numero_unidad: String(n), placa: `QA-${n}` }))
const celda = (bus, fecha, posicion, extra = {}) => ({ bus_id: `b${bus}`, unidad: String(bus), placa: `QA-${bus}`, fecha, posicion, tipo: 'FRECUENCIA', estado: 'PROPUESTO', nombre: 'FRE-1 · Ambato → Cuenca', ruta: 'Ambato → Cuenca', resolucion: 'ANT-QA', salida: `${fecha}T12:00:00Z`, llegada: `${fecha}T15:00:00Z`, motivos: [], ...extra })
const respuesta = { grupo: { nombre: 'Provincial' }, fechas, celdas: [celda(40, fechas[0], 0), celda(41, fechas[0], 1, { tipo: 'PARADA', estado: 'PARADA' }), celda(45, fechas[1], 0, { sustitucion: { motivo: 'Unidad de reserva' } }), celda(40, fechas[1], 1, { tipo: 'PARADA', estado: 'PARADA' })] }

test('la propuesta agrupada conserva la posición original y agrega el bus de reserva', () => {
  const antes = JSON.stringify(respuesta)
  const vista = propuestaPorUnidad(respuesta, ['b40', 'b41'], buses)
  assert.deepEqual(vista.map(b => b.id), ['b40', 'b41', 'b45'])
  assert.equal(vista[0].celdas[fechas[1]][0].posicion, 1)
  assert.equal(vista[2].celdas[fechas[1]][0].posicion, 0)
  assert.equal(vista[1].celdas[fechas[1]].length, 0, 'sustituir no inventa otro turno para el bus desplazado')
  assert.equal(JSON.stringify(respuesta), antes)
})

test('una asignación duplicada conflictiva permanece visible sin sobrescribir posiciones', () => {
  const d = { ...respuesta, celdas: [...respuesta.celdas, celda(40, fechas[0], 2, { estado: 'CONFLICTO', motivos: ['Bus ocupado'] })] }
  assert.equal(propuestaPorUnidad(d, ['b40'], buses)[0].celdas[fechas[0]].length, 2)
})

const server = await createServer({ configFile: false, server: { middlewareMode: true, hmr: false }, plugins: [react()] })
const { default: Matriz } = await server.ssrLoadModule('/src/modules/horarios/MatrizPropuesta.jsx')
after(() => server.close())
const nodes = t => Array.isArray(t) ? t.flatMap(nodes) : t?.props ? [t, ...nodes(t.props.children)] : []
const texto = t => Array.isArray(t) ? t.map(texto).join('') : t?.props ? texto(t.props.children) : typeof t === 'string' ? t : ''
test('editar una tarjeta usa fecha y posición de negocio, no el índice de la fila visual', () => {
  let elegida
  const tree = Matriz({ respuesta, buses, seleccionados: ['b40', 'b41'], ocupado: false, editar: c => { elegida = c } })
  const botones = nodes(tree).filter(n => n.type === 'button')
  botones.find(b => b.props['aria-label'] === 'Sustituir bus 45, 2026-12-02, posición 1').props.onClick()
  assert.deepEqual(elegida, { fecha: fechas[1], posicion: 0, bus_id: 'b45', motivo: 'Unidad de reserva' })
  assert.ok(texto(tree).includes('Las paradas propuestas no crean bloqueos de descanso.'))
  assert.ok(texto(tree).includes('07:00'), 'la hora se presenta en Ecuador')
  assert.ok(!nodes(tree).some(n => n.type === 'button' && texto(n) === 'Publicar'))
})

test('una programación publicada conserva su identidad y no permite sustituir buses', () => {
  let ediciones = 0
  const cambiados = buses.map(b => ({ ...b, numero_unidad: '999', placa: 'CAMBIO' }))
  const tree = Matriz({ respuesta, buses: cambiados, seleccionados: ['b40', 'b41'], ocupado: false, publicada: true, viajes: [{ fecha: fechas[0], posicion: 0, viaje_id: 'viaje-publicado' }], editar: () => { ediciones++ } })
  const botones = nodes(tree).filter(n => n.type === 'button')
  assert.ok(botones.every(b => b.props.disabled))
  botones[0].props.onClick()
  assert.equal(ediciones, 0)
  assert.ok(texto(tree).includes('Unidad #40'))
  assert.ok(!texto(tree).includes('Unidad #999'))
  assert.ok(texto(tree).includes('viaje-publicado'))
  assert.ok(!texto(tree).includes('Sustituir bus'))
})
