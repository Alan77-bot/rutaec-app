import { useEffect, useState } from 'react'
import Dialogo from '../../components/ui/Dialogo'

async function pedir(id, opciones = {}) {
  const respuesta = await fetch(`/api/horarios/planificacion/viajes/${id}/chofer`, { credentials: 'include', ...opciones })
  const cuerpo = await respuesta.json()
  if (!respuesta.ok) throw new Error(cuerpo.error || 'No se pudo consultar el chofer del viaje.')
  return cuerpo.datos
}
const fecha = valor => new Date(valor).toLocaleString('es-EC', { timeZone: 'America/Guayaquil', dateStyle: 'short', timeStyle: 'short' })

export default function ChoferViaje({ viajeId, cerrar }) {
  const [datos, setDatos] = useState(null), [usuario, setUsuario] = useState('')
  const [ocupado, setOcupado] = useState(false), [error, setError] = useState(''), [aviso, setAviso] = useState(''), [recarga, setRecarga] = useState(0)
  function recibir(d) { setDatos(d); setUsuario(d.historial.find(a => !a.retirado_en)?.usuario_id || '') }
  useEffect(() => {
    const c = new AbortController()
    pedir(viajeId, { signal: c.signal }).then(d => { if (!c.signal.aborted) recibir(d) })
      .catch(e => { if (!c.signal.aborted) setError(e.message) })
    return () => c.abort()
  }, [viajeId, recarga])
  async function guardar(e) {
    e.preventDefault(); if (ocupado || !datos) return
    setOcupado(true); setError(''); setAviso('')
    try {
      recibir(await pedir(viajeId, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ usuario_id: usuario || null, asignacion_actual_id: datos.asignacion_actual_id }) }))
      setAviso(usuario ? 'Chofer asignado a este viaje.' : 'Asignación retirada. El chofer ya no tiene acceso a este viaje.')
    } catch (e) { setError(e.message) } finally { setOcupado(false) }
  }
  const actual = datos?.historial.find(a => !a.retirado_en)
  return <Dialogo panelProps={{ 'aria-labelledby': 'chofer-viaje-titulo' }}>
    <header className="modal-header"><div><h2 id="chofer-viaje-titulo">Chofer de este viaje</h2><p>La asignación autoriza únicamente esta salida.</p></div><button aria-label="Cerrar asignación de chofer" disabled={ocupado} onClick={cerrar}>×</button></header>
    {error && <p role="alert">{error} <button type="button" disabled={ocupado} onClick={() => { setDatos(null); setError(''); setRecarga(v => v + 1) }}>Recargar</button></p>}
    {aviso && <p role="status">{aviso}</p>}
    {!datos && !error && <p role="status">Consultando chofer y personal disponible…</p>}
    {datos && <>
      <p>Salida: {fecha(datos.viaje.inicio)} · Llegada: {fecha(datos.viaje.fin)}</p>
      {actual && !actual.autorizado && <p className="auth-aviso">La asignación guardada ya no permite acceso. Revisa la vigencia y el personal del bus.</p>}
      <form onSubmit={guardar}><fieldset disabled={ocupado} className="rutas-formulario">
        <label>Chofer<select value={usuario} onChange={e => setUsuario(e.target.value)}>
          <option value="">Sin chofer · retirar asignación</option>
          {actual && !datos.candidatos.some(p => p.usuario_id === actual.usuario_id) && <option value={actual.usuario_id} disabled>{actual.nombres} {actual.apellidos} · No disponible</option>}
          {datos.candidatos.map(p => <option key={p.id} value={p.usuario_id}>{p.nombres} {p.apellidos}</option>)}
        </select></label>
        {!datos.candidatos.length && <p>No hay choferes elegibles. Asigna personal activo y verificado a esta unidad en Flota de buses.</p>}
        <button className="btn btn-oscuro" type="submit">{ocupado ? 'Guardando…' : 'Guardar asignación'}</button>
      </fieldset></form>
      <h3>Historial de asignaciones</h3>
      {!datos.historial.length ? <p>Este viaje todavía no tiene chofer asignado.</p> : <ul>{datos.historial.map(a => <li key={a.id}><strong>{a.nombres} {a.apellidos}</strong><p>{fecha(a.asignado_en)} · {a.retirado_en ? `Retirada: ${fecha(a.retirado_en)}` : a.autorizado ? `Vigente hasta ${fecha(a.vence_en)}` : 'Sin acceso vigente'}</p></li>)}</ul>}
    </>}
  </Dialogo>
}
