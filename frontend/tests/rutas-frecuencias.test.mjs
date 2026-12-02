import { test, after } from 'node:test'
import assert from 'node:assert/strict'
import { createServer } from 'vite'
import react from '@vitejs/plugin-react'
import { horaLlegada } from '../src/modules/horarios/horaLlegada.js'

let states, cursor, effects, mounted, requests, falla
globalThis.servicioHooks = {
  useState(initial) { const i = cursor++; if (!(i in states)) states[i] = typeof initial === 'function' ? initial() : initial; return [states[i], value => { states[i] = typeof value === 'function' ? value(states[i]) : value }] },
  useEffect(effect) { if (!mounted) effects.push(effect) },
  useCallback(fn) { return fn },
}
globalThis.servicioContext = { sesion: { rol: 'cooperativa', coopId: 'coop-a' }, ejecutar: async fn => { try { return { ok: true, datos: await fn() } } catch (error) { return { ok: false, error } } } }
const server = await createServer({ configFile: false, server: { middlewareMode: true, hmr: false }, plugins: [
  { name: 'servicio-test', enforce: 'pre',
    transform(code, id) { if (id.endsWith('/RutasFrecuencias.jsx')) return code.replace("from 'react'", "from 'virtual:servicio-hooks'").replace("from '../../context/AppContext'", "from 'virtual:servicio-context'") },
    resolveId(id) { if (id.startsWith('virtual:servicio-')) return '\0' + id },
    load(id) {
      if (id === '\0virtual:servicio-hooks') return 'export const {useState,useEffect,useCallback} = globalThis.servicioHooks'
      if (id === '\0virtual:servicio-context') return 'export const useApp = () => globalThis.servicioContext'
    },
  }, react(),
] })
const { default: Pantalla } = await server.ssrLoadModule('/src/modules/rutas/RutasFrecuencias.jsx')
const originalFetch = globalThis.fetch
after(async () => { globalThis.fetch = originalFetch; delete globalThis.servicioHooks; delete globalThis.servicioContext; await server.close() })
const paradas = [{ terminal_id: 'a', ciudad: 'Ambato', minutos_desde_origen: 0 }, { terminal_id: 'b', ciudad: 'Latacunga', minutos_desde_origen: 120 }]
const ruta = { id: 'ruta-a', cooperativa_id: 'coop-a', nombre: 'Ambato – Latacunga', activa: true, paradas }
const frecuencia = { id: 'frec-a', cooperativa_id: 'coop-a', ruta_id: ruta.id, ruta: ruta.nombre, codigo: 'AMB-LAT-2330', resolucion_id: 'res-a', resolucion: 'ANT-QA', hora_salida: '23:30', dias: [1, 5], activa: true }
const nodes = tree => Array.isArray(tree) ? tree.flatMap(nodes) : tree?.props ? [tree, ...nodes(tree.props.children)] : []
const text = tree => Array.isArray(tree) ? tree.map(text).join('') : tree?.props ? text(tree.props.children) : typeof tree === 'string' ? tree : ''
function render() { cursor = 0; return Pantalla({}) }
const button = label => nodes(render()).find(n => n.type === 'button' && text(n) === label)
const field = label => nodes(render()).find(n => n.type === 'label' && text(n).startsWith(label))?.props.children
function input(label) { return nodes(field(label)).find(n => n.type === 'input' || n.type === 'select') }
async function setup(conFrecuencia = false) {
  states = []; cursor = 0; effects = []; mounted = false; requests = []; falla = false
  globalThis.fetch = async (url, init = {}) => {
    requests.push({ url, init })
    if (init.method === 'POST' || init.method === 'PUT') return falla ? Response.json({ error: 'La resolución no está vigente' }, { status: 400 }) : Response.json({ datos: { ruta_id: ruta.id, frecuencia_id: frecuencia.id } })
    const datos = url.endsWith('/servicios') ? (conFrecuencia ? [frecuencia] : []) : url.includes('/terminales') ? ['a', 'b'].map(id => ({ id, nombre: id, ciudades: { nombre: id } })) : url.includes('/resoluciones') ? [{ id: 'res-a', numero: 'ANT-QA', autoridad: 'QA' }] : [ruta]
    return Response.json({ datos })
  }
  render(); mounted = true
  for (const effect of effects) effect()
  for (let i = 0; i < 6; i++) await new Promise(resolve => setImmediate(resolve))
}
function completar() {
  input('Recorrido').props.onChange({ target: { value: ruta.id } })
  input('Código de frecuencia').props.onChange({ target: { value: 'AMB-LAT-2330' } })
  input('Resolución').props.onChange({ target: { value: 'res-a' } })
  input('Salida').props.onChange({ target: { value: '23:30' } })
}
test('un formulario envía recorrido, paradas, resolución y horario en una sola solicitud', async () => {
  await setup(); button('Nueva ruta y frecuencia').props.onClick(); completar()
  assert.equal(input('Llegada estimada').props.value, '01:30 (+1 día)')
  await nodes(render()).find(n => n.type === 'form').props.onSubmit({ preventDefault() {} })
  const cambios = requests.filter(r => r.init.method === 'POST' || r.init.method === 'PUT')
  assert.equal(cambios.length, 1)
  assert.equal(cambios[0].url, '/api/rutas/servicios')
  assert.equal(cambios[0].init.credentials, 'include')
  const body = JSON.parse(cambios[0].init.body)
  assert.equal(body.ruta_id, ruta.id); assert.equal(body.ruta.paradas.length, 2)
  assert.equal(body.frecuencia.hora_salida, '23:30'); assert.equal(body.frecuencia.resolucion_id, 'res-a')
  assert.ok(!nodes(render()).some(n => n.type === 'form'))
})
test('un error mantiene el formulario y sus datos para corregir, sin crear rutas por separado', async () => {
  await setup(); button('Nueva ruta y frecuencia').props.onClick(); completar(); falla = true
  await nodes(render()).find(n => n.type === 'form').props.onSubmit({ preventDefault() {} })
  assert.equal(input('Código de frecuencia').props.value, 'AMB-LAT-2330')
  assert.ok(text(render()).includes('La resolución no está vigente'))
  assert.equal(requests.filter(r => r.init.method === 'POST').length, 1)
})
test('edita la frecuencia existente y bloquea sus paradas utilizadas', async () => {
  await setup(true); button('Editar horario').props.onClick()
  assert.ok(text(render()).includes('Recorrido registrado'))
  assert.ok(!button('Agregar parada intermedia'))
  await nodes(render()).find(n => n.type === 'form').props.onSubmit({ preventDefault() {} })
  assert.equal(requests.find(r => r.init.method === 'PUT').url, '/api/rutas/servicios/frec-a')
})
test('la búsqueda filtra por recorrido sin ocultar otros registros permanentemente', async () => {
  await setup(true)
  const buscar = () => nodes(render()).find(n => n.type === 'input' && n.props.type === 'search')
  buscar().props.onChange({ target: { value: 'No existe' } }); assert.ok(text(render()).includes('No hay coincidencias.'))
  buscar().props.onChange({ target: { value: 'Ambato' } }); assert.ok(button('Editar horario'))
})
test('llegada cruza medianoche y usa el último minuto acumulado, no la suma de tramos', () => {
  assert.equal(horaLlegada('23:30', [{ minutos_desde_origen: 0 }, { minutos_desde_origen: 60 }, { minutos_desde_origen: 120 }]), '01:30 (+1 día)')
})
test('eliminar exige confirmar y cancelar no envía ninguna solicitud', async () => {
  await setup(true); button('Eliminar frecuencia').props.onClick()
  assert.ok(button('Confirmar eliminación'))
  button('Cancelar').props.onClick()
  assert.equal(requests.filter(r => r.init.method === 'DELETE').length, 0)
})
test('un recorrido nuevo permite insertar paradas y presenta el origen como inicio fijo', async () => {
  await setup(); button('Nueva ruta y frecuencia').props.onClick()
  assert.ok(text(render()).includes('Inicio · 0 min'))
  button('Agregar parada intermedia').props.onClick()
  assert.equal(nodes(render()).filter(n => n.type === 'select' && nodes(n.props.children).some(o => o.type === 'option' && o.props.value === 'a')).length, 3)
})
