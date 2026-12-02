import { useEffect, useState } from 'react'
import { useApp } from '../../context/AppContext'

const dia = offset => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Guayaquil' }).format(Date.now() + offset * 86400000)
const fecha = valor => new Date(valor).toLocaleString('es-EC', { timeZone: 'America/Guayaquil', dateStyle: 'medium', timeStyle: 'short' })
async function pedir(ruta, signal) {
  const r = await fetch(`/api/chofer/viajes${ruta}`, { credentials: 'include', signal })
  const b = await r.json()
  if (!r.ok) throw new Error(b.error || 'No se pudieron consultar tus viajes.')
  return b.datos
}

export default function MisViajesChofer() {
  const { sesion } = useApp()
  const [desde, setDesde] = useState(() => dia(0)), [hasta, setHasta] = useState(() => dia(7))
  const [respuesta, setRespuesta] = useState(null), [error, setError] = useState(''), [recarga, setRecarga] = useState(0)
  const [elegido, setElegido] = useState(null), [detalle, setDetalle] = useState(null), [errorDetalle, setErrorDetalle] = useState('')
  const clave = `${sesion?.id}|${sesion?.coopId}|${desde}|${hasta}|${recarga}`
  const viajes = respuesta?.clave === clave ? respuesta.viajes : null
  useEffect(() => {
    const c = new AbortController()
    pedir('?' + new URLSearchParams({ desde, hasta }), c.signal)
      .then(lista => { if (!c.signal.aborted) { setRespuesta({ clave, viajes: lista }); setError('') } })
      .catch(e => { if (!c.signal.aborted) { setRespuesta({ clave, viajes: [] }); setError(e.message) } })
    return () => c.abort()
  }, [desde, hasta, clave])
  useEffect(() => {
    const actualizar = () => setRecarga(v => v + 1)
    const timer = setInterval(actualizar, 30000)
    window.addEventListener('focus', actualizar)
    return () => { clearInterval(timer); window.removeEventListener('focus', actualizar) }
  }, [])
  useEffect(() => {
    const c = new AbortController()
    if (elegido && viajes?.some(v => v.id === elegido)) {
      pedir(`/${elegido}`, c.signal).then(d => { if (!c.signal.aborted) { setDetalle({ clave, datos: d }); setErrorDetalle('') } })
        .catch(e => { if (!c.signal.aborted) { setDetalle({ clave, datos: null }); setErrorDetalle(e.message) } })
    }
    return () => c.abort()
  }, [elegido, viajes, clave])
  const visible = detalle?.clave === clave && detalle.datos?.id === elegido ? detalle.datos : null
  return <>
    <div className="pch-filtros"><label>Desde<input type="date" value={desde} onChange={e => setDesde(e.target.value)} /></label><label>Hasta<input type="date" min={desde} value={hasta} onChange={e => setHasta(e.target.value)} /></label><button className="btn btn-claro" onClick={() => setRecarga(v => v + 1)}>Actualizar</button></div>
    {error && <p role="alert">{error}</p>}
    {!viajes && <p role="status">Consultando asignaciones vigentes…</p>}
    {viajes?.length === 0 && !error && <div className="pch-vacio"><img src="/img/bus-normal.jpg" alt="" /><h3>No tienes viajes asignados en estas fechas</h3><p>Revisa otro rango o consulta a tu gerente. Las asignaciones retiradas o vencidas dejan de estar disponibles.</p></div>}
    {viajes?.map(v => <article className="pch-viaje" key={v.id}>
      <div><span className="badge">{v.estado === 'CERRADO' ? 'Ventas cerradas' : 'Publicado'}</span><h3>{v.ruta}</h3><p>{v.frecuencia} · Bus {v.numero_unidad} · {v.placa}</p></div>
      <dl className="pch-datos"><div><dt>Salida</dt><dd>{fecha(v.inicio)}</dd></div><div><dt>Llegada</dt><dd>{fecha(v.fin)}</dd></div></dl>
      <button className="btn btn-claro" aria-expanded={elegido === v.id} onClick={() => { setElegido(elegido === v.id ? null : v.id); setDetalle(null); setErrorDetalle('') }}>{elegido === v.id ? 'Ocultar paradas' : 'Ver recorrido y paradas'}</button>
      {elegido === v.id && <div>
        {errorDetalle && <p role="alert">{errorDetalle}</p>}
        {!visible && !errorDetalle && <p role="status">Comprobando acceso al viaje…</p>}
        {visible && <ol className="pch-paradas">{visible.paradas.map(p => <li key={p.orden}><strong>{p.nombre}</strong><span>{p.llegada && `Llegada: ${fecha(p.llegada)}`}{p.salida && ` · Salida: ${fecha(p.salida)}`}</span></li>)}</ol>}
      </div>}
    </article>)}
    <p className="pch-nota">Horarios de Ecuador continental. Las asignaciones se actualizan cada 30 segundos y al volver a esta ventana.</p>
  </>
}
