import { useState } from 'react'
import GestionCatalogo from '../../components/GestionCatalogo'
import Dialogo from '../../components/ui/Dialogo'

async function pedir(ruta = '', opciones = {}) {
  const respuesta = await fetch('/api/horarios/grupos-frecuencias' + ruta, { credentials: 'include', ...opciones })
  const cuerpo = await respuesta.json()
  if (!respuesta.ok) throw new Error(cuerpo.error || 'No se pudieron consultar las autorizaciones')
  return cuerpo
}
export default function GruposBuses() {
  const [grupo, setGrupo] = useState(null), [frecuencias, setFrecuencias] = useState([]), [seleccion, setSeleccion] = useState([])
  const [cargando, setCargando] = useState(false), [guardando, setGuardando] = useState(false), [error, setError] = useState(''), [mensaje, setMensaje] = useState(''), [buscar, setBuscar] = useState('')
  const [cargaCorrecta, setCargaCorrecta] = useState(false)
  async function abrir(fila) {
    setGrupo(fila); setCargando(true); setCargaCorrecta(false); setError(''); setMensaje(''); setBuscar(''); setFrecuencias([]); setSeleccion([])
    try {
      const { datos } = await pedir()
      const actual = datos.grupos.find(g => g.id === fila.id)
      if (!actual) throw new Error('El grupo ya no está disponible')
      setGrupo(actual); setFrecuencias(datos.frecuencias); setSeleccion(actual.frecuencia_ids); setCargaCorrecta(true)
    } catch (e) { setError(e.message) } finally { setCargando(false) }
  }
  async function guardar(e) {
    e.preventDefault(); if (guardando || cargando || !cargaCorrecta) return
    setGuardando(true); setError('')
    try {
      await pedir('/' + grupo.id, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ frecuencia_ids: seleccion }) })
      setGrupo(null); setMensaje('Frecuencias autorizadas actualizadas. Los viajes existentes se conservan.')
    } catch (e) { setError(e.message) } finally { setGuardando(false) }
  }
  const visibles = frecuencias.filter(f => `${f.codigo} ${f.ruta} ${f.hora_salida}`.toLocaleLowerCase().includes(buscar.toLocaleLowerCase()))
  return <section>
    <p>Configura qué frecuencias puede operar cada grupo de buses.</p>
    {mensaje && <p role="status">{mensaje}</p>}
    <GestionCatalogo recurso="grupos" accionesExtra={fila => <button className="btn btn-oscuro" onClick={() => abrir(fila)}>Frecuencias autorizadas</button>} />
    {grupo && <Dialogo panelProps={{ 'aria-labelledby': 'grupo-frecuencias-titulo' }}>
      <header className="modal-header"><div><h2 id="grupo-frecuencias-titulo">Frecuencias de {grupo.nombre}</h2><p>{grupo.tipo} · {seleccion.length} autorizadas</p></div><button type="button" aria-label="Cerrar" disabled={guardando || cargando} onClick={() => setGrupo(null)}>×</button></header>
      {error && <p role="alert" className="auth-aviso">{error} {!cargaCorrecta && <button className="btn btn-claro" onClick={() => abrir(grupo)}>Reintentar</button>}</p>}
      {cargando ? <p role="status">Cargando autorizaciones…</p> : <form onSubmit={guardar}><fieldset className="rutas-formulario" disabled={guardando}>
        {!grupo.activo && <p role="status">Grupo inactivo: actívalo para autorizar frecuencias. Puedes retirar todas las autorizaciones.</p>}
        {!seleccion.length && <p role="status">Sin frecuencias autorizadas: este grupo no podrá generar viajes nuevos.</p>}
        <label>Buscar frecuencia<input type="search" value={buscar} onChange={e => setBuscar(e.target.value)} placeholder="Código, ruta u hora" /></label>
        {!visibles.length && <p>No hay frecuencias disponibles para esta búsqueda.</p>}
        {visibles.map(f => <label key={f.id} className="ruta-parada" style={{ display: 'flex', flexDirection: 'row', gap: 12, alignItems: 'start' }}>
          <input type="checkbox" checked={seleccion.includes(f.id)} disabled={!seleccion.includes(f.id) && (!f.disponible || !grupo.activo)} onChange={e => setSeleccion(ids => e.target.checked ? [...ids, f.id] : ids.filter(id => id !== f.id))} />
          <span><b>{f.hora_salida} · {f.ruta}</b><small style={{ display: 'block' }}>{f.codigo} · Resolución {f.resolucion}</small>{!f.disponible && <small>Inactiva, ruta desactivada o resolución fuera de vigencia. Retírala o actualiza su configuración.</small>}</span>
        </label>)}
      </fieldset><footer className="modal-footer"><button type="button" className="btn btn-claro" disabled={guardando} onClick={() => setGrupo(null)}>Cancelar</button><button className="btn btn-oscuro" disabled={guardando || !cargaCorrecta || (!grupo.activo && seleccion.length > 0)}>{guardando ? 'Guardando…' : 'Guardar autorizaciones'}</button></footer></form>}
    </Dialogo>}
  </section>
}
