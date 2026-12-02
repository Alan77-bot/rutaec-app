import { after, test } from 'node:test'
import assert from 'node:assert/strict'
import { createServer } from 'vite'
import react from '@vitejs/plugin-react'

let states, cursor, pending, dependencies, cleanups, context, Component, props, requests, data, failure
globalThis.choferViajesHooks = {
  useState(initial) { const i = cursor++; if (!(i in states)) states[i] = typeof initial === 'function' ? initial() : initial; return [states[i], value => { states[i] = typeof value === 'function' ? value(states[i]) : value }] },
  useEffect(effect, deps) { const i = cursor++; if (!dependencies[i] || deps.some((x, j) => !Object.is(x, dependencies[i][j]))) { dependencies[i] = deps; pending.push(() => { cleanups[i]?.(); cleanups[i] = effect() }) } },
}
globalThis.choferViajesContext = () => context
const server = await createServer({ configFile: false, server: { middlewareMode: true, hmr: false }, plugins: [
  { name: 'chofer-viajes-test', enforce: 'pre',
    transform(code, id) { if (/\/(MisViajesChofer|ChoferViaje)\.jsx$/.test(id)) return code.replace("from 'react'", "from 'virtual:cv-hooks'").replace("from '../../context/AppContext'", "from 'virtual:cv-context'") },
    resolveId(id) { if (id.startsWith('virtual:cv-')) return '\0' + id },
    load(id) { if (id === '\0virtual:cv-hooks') return 'export const {useState,useEffect} = globalThis.choferViajesHooks'; if (id === '\0virtual:cv-context') return 'export const useApp = () => globalThis.choferViajesContext()' },
  }, react(),
] })
const { default: MisViajes } = await server.ssrLoadModule('/src/modules/chofer/MisViajesChofer.jsx')
const { default: Asignar } = await server.ssrLoadModule('/src/modules/horarios/ChoferViaje.jsx')
const originalFetch = globalThis.fetch, originalWindow = globalThis.window
const nodes = t => Array.isArray(t) ? t.flatMap(nodes) : t?.props ? [t, ...nodes(t.props.children)] : []
const text = t => Array.isArray(t) ? t.map(text).join('') : t?.props ? text(t.props.children) : typeof t === 'string' ? t : ''
function render() { cursor = 0; return Component(props) }
async function flush() { for (let i = 0; i < 10; i++) { render(); const queue = pending; pending = []; queue.forEach(fn => fn()); await new Promise(resolve => setImmediate(resolve)) } }
function cleanup() { cleanups?.forEach(fn => fn?.()) }
after(async () => { cleanup(); globalThis.fetch = originalFetch; globalThis.window = originalWindow; delete globalThis.choferViajesHooks; delete globalThis.choferViajesContext; await server.close() })
const viaje = { id: 'viaje-a', ruta: 'Ambato - Quito', frecuencia: 'AMB-UIO-0700', numero_unidad: '40', placa: 'QA-40', inicio: '2026-12-03T12:00:00Z', fin: '2026-12-03T15:00:00Z', estado: 'PUBLICADO', paradas: [{ orden: 1, nombre: 'Terminal Ambato', salida: '2026-12-03T12:00:00Z' }, { orden: 2, nombre: 'Terminal Quito', llegada: '2026-12-03T15:00:00Z' }] }
async function setup(component, datos) {
  cleanup(); states = []; cursor = 0; pending = []; dependencies = []; cleanups = []; requests = []; failure = false; data = datos
  context = { sesion: { id: 'chofer-a', coopId: 'coop-a' } }; Component = component; props = { viajeId: viaje.id, cerrar() {} }
  globalThis.window = new EventTarget()
  globalThis.fetch = async (url, init = {}) => {
    requests.push({ url, init })
    if (failure) return Response.json({ error: 'Otra sesión cambió el chofer. Recarga antes de guardar.' }, { status: 409 })
    if (component === MisViajes) return Response.json({ datos: url.includes('?') ? data : viaje })
    return Response.json({ datos: data })
  }
  await flush()
}
const button = label => nodes(render()).find(n => n.type === 'button' && text(n) === label)
const gestion = () => ({ viaje, candidatos: [{ id: 'pb-a', usuario_id: 'chofer-a', nombres: 'Ana', apellidos: 'Prueba' }], historial: [], asignacion_actual_id: null })
test('chofer consulta por sesión, abre las paradas y no envía IDs de otro usuario', async () => {
  await setup(MisViajes, [viaje]); assert.ok(text(render()).includes(viaje.ruta))
  button('Ver recorrido y paradas').props.onClick(); await flush()
  assert.ok(text(render()).includes('Terminal Quito'))
  assert.ok(requests.some(r => r.url === '/api/chofer/viajes/viaje-a'))
  assert.ok(requests.every(r => r.init.credentials === 'include' && !r.url.includes('usuario_id')))
})
test('actualizar retira inmediatamente los datos de una asignación revocada', async () => {
  await setup(MisViajes, [viaje]); button('Ver recorrido y paradas').props.onClick(); await flush()
  data = []; button('Actualizar').props.onClick()
  assert.ok(!text(render()).includes('Terminal Quito'))
  await flush(); assert.ok(text(render()).includes('No tienes viajes asignados')); assert.ok(!text(render()).includes(viaje.ruta))
})
test('un cambio de sesión no conserva los viajes del chofer anterior', async () => {
  await setup(MisViajes, [viaje]); context = { sesion: { id: 'chofer-b', coopId: 'coop-b' } }; data = []
  assert.ok(!text(render()).includes(viaje.ruta)); await flush()
  assert.ok(text(render()).includes('No tienes viajes asignados'))
})
test('gerente guarda el chofer con la versión de asignación que consultó', async () => {
  await setup(Asignar, gestion())
  nodes(render()).find(n => n.type === 'select').props.onChange({ target: { value: 'chofer-a' } })
  await nodes(render()).find(n => n.type === 'form').props.onSubmit({ preventDefault() {} })
  const escritura = requests.find(r => r.init.method === 'PUT')
  assert.equal(escritura.url, '/api/horarios/planificacion/viajes/viaje-a/chofer')
  assert.deepEqual(JSON.parse(escritura.init.body), { usuario_id: 'chofer-a', asignacion_actual_id: null })
})
test('conflicto de otra sesión mantiene el formulario y pide recargar', async () => {
  await setup(Asignar, gestion()); failure = true
  await nodes(render()).find(n => n.type === 'form').props.onSubmit({ preventDefault() {} })
  assert.ok(text(render()).includes('Otra sesión cambió el chofer'))
  assert.ok(nodes(render()).some(n => n.type === 'form')); assert.ok(button('Recargar'))
})
