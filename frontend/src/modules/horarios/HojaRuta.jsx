import { useEffect, useState } from 'react'
import { useApp } from '../../context/AppContext'
import Dialogo from '../../components/ui/Dialogo'
import './HojaRuta.css'
import AgendaBuses from './AgendaBuses'
import Viajes from './Viajes'
import PropuestaRotacion from './PropuestaRotacion'
import ChoferViaje from './ChoferViaje'

const fecha = (offset = 0) => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Guayaquil' }).format(new Date(Date.now() + offset * 86400000))
async function pedir(ruta, opciones = {}) { const r = await fetch(ruta, { credentials:'include', ...opciones }); const b = await r.json(); if (!r.ok) throw new Error(b.error || 'No se pudo consultar la planificación.'); return b.datos }
export default function HojaRuta() {
  const { sesion } = useApp()
  const [desde, setDesde] = useState(fecha()), [hasta, setHasta] = useState(fecha(7))
  const [respuesta, setRespuesta] = useState(null), [catalogo, setCatalogo] = useState(null), [grupoId, setGrupoId] = useState('')
  const [cargando, setCargando] = useState(false), [errorGrupos, setErrorGrupos] = useState(''), [reintento, setReintento] = useState(0)
  const grupos = catalogo?.coop === sesion.coopId ? catalogo.lista : []
  const clave = `${sesion.coopId}|${grupoId}|${desde}|${hasta}`
  const datos = respuesta?.clave === clave ? respuesta.datos : null
  const frecuencias = datos?.filas.filter(f => f.tipo === 'FRECUENCIA' && f.autorizada && f.activa) || []
  const [error, setError] = useState(''), [version, setVersion] = useState(0), [modal, setModal] = useState(false), [manual, setManual] = useState(false)
  const [agendaAbierta, setAgendaAbierta] = useState(false)
  const [propuestaAbierta, setPropuestaAbierta] = useState(false)
  const [viajeChofer, setViajeChofer] = useState(null)
  const [ocupado, setOcupado] = useState(false), [resultado, setResultado] = useState(null)
  const [form, setForm] = useState({ frecuencia_id:'', bus_ids:[], desde:fecha(1), hasta:fecha(7), minutos_cierre:'60' })
  useEffect(() => {
    const c = new AbortController(); setGrupoId(''); setRespuesta(null); setErrorGrupos('')
    pedir('/api/horarios/planificacion/grupos', {signal:c.signal})
      .then(lista => { if (!c.signal.aborted) setCatalogo({coop:sesion.coopId,lista}) })
      .catch(e => { if (!c.signal.aborted) setErrorGrupos(e.message) })
    return () => c.abort()
  }, [sesion.coopId,reintento])
  useEffect(() => {
    const c = new AbortController(); setError('')
    setRespuesta(null)
    if (!grupoId) { setCargando(false); return () => c.abort() }
    setCargando(true)
    pedir('/api/horarios/planificacion?' + new URLSearchParams({ desde,hasta,grupo_id:grupoId }), { signal:c.signal })
      .then(d => { if (!c.signal.aborted) setRespuesta({clave,datos:d}) })
      .catch(e => { if (!c.signal.aborted) setError(e.message) })
      .finally(() => { if (!c.signal.aborted) setCargando(false) })
    return () => c.abort()
  }, [desde,hasta,version,grupoId,clave])
  const busesDisponibles = datos?.buses.filter(b => b.estado === 'ACTIVO' && b.asientos_activos === b.capacidad && b.grupo_activo && b.frecuencia_ids?.includes(form.frecuencia_id)) || []
  const cerrar = () => { if (!ocupado) setModal(false) }
  async function generar(e) {
    e.preventDefault(); if (ocupado) return; setOcupado(true); setError(''); setResultado(null)
    try {
      const salida = await pedir('/api/horarios/planificacion/rotar', { method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({ ...form,minutos_cierre:Number(form.minutos_cierre) }) })
      setResultado(salida); setModal(false); setDesde(form.desde); setHasta(form.hasta); setVersion(v=>v+1)
    } catch(e) { setError(e.message) } finally { setOcupado(false) }
  }
  return <section>
    <h2>Hoja de ruta</h2><p>Consulta los buses asignados a cada frecuencia por grupo y fecha.</p>
    {viajeChofer && <ChoferViaje key={viajeChofer} viajeId={viajeChofer} cerrar={() => setViajeChofer(null)} />}
    <div className="acciones"><button className="btn btn-claro" onClick={() => setAgendaAbierta(v => !v)}>{agendaAbierta ? 'Volver a la hoja de ruta' : 'Mantenimiento y descansos'}</button></div>
    {agendaAbierta ? <section className="panel"><AgendaBuses /><button className="btn btn-claro" onClick={() => {setAgendaAbierta(false);setVersion(v=>v+1)}}>Cerrar y actualizar hoja</button></section> : <>
    <div className="acciones hoja-filtros"><label>Grupo de buses<select value={grupoId} onChange={e=>{setGrupoId(e.target.value);setResultado(null);setForm({...form,frecuencia_id:'',bus_ids:[]})}}><option value="">Selecciona un grupo…</option>{grupos.map(g=><option key={g.id} value={g.id}>{g.nombre}{g.activo?'':' · Inactivo'}</option>)}</select></label><label>Desde<input type="date" value={desde} onChange={e=>setDesde(e.target.value)} /></label><label>Hasta<input type="date" min={desde} value={hasta} onChange={e=>setHasta(e.target.value)} /></label>
      <button className="btn btn-claro" disabled={!grupoId||cargando} onClick={()=>setVersion(v=>v+1)}>Actualizar hoja</button><button className="btn btn-oscuro" disabled={!datos} onClick={()=>setPropuestaAbierta(v=>!v)}>{propuestaAbierta?'Ocultar programación':'Programación y borradores'}</button><button className="btn btn-claro" disabled={!datos?.grupo.activo||!frecuencias.length} onClick={()=>{setError('');setModal(true)}}>Publicar una frecuencia</button><button className="btn btn-claro" onClick={()=>setManual(v=>!v)}>{manual?'Ocultar programación':'Programación manual'}</button>
    </div>
    <p className="hoja-ayuda">Rango de 1 a 31 días · Hora de Ecuador continental. Consultar esta hoja no publica viajes.</p>
    {errorGrupos && <p role="alert">{errorGrupos} <button className="btn btn-claro" onClick={()=>setReintento(v=>v+1)}>Reintentar grupos</button></p>}
    {error && <p role="alert" className="auth-aviso">{error}</p>}
    {resultado && <div role="status" className="panel"><p>{resultado.creados.length} viajes publicados; {resultado.omitidos.length} fechas omitidas.</p>{resultado.omitidos.map((o,i)=><p key={i}>{o.fecha}: {o.motivo}</p>)}</div>}
    {!grupoId && <div className="panel">Selecciona un grupo para consultar sus frecuencias y buses.</div>}
    {cargando && <p role="status">Cargando asignaciones…</p>}
    {datos && <>
      {propuestaAbierta&&<PropuestaRotacion key={`${grupoId}|${desde}|${hasta}|${version}`} datos={datos} desde={desde} hasta={hasta} cerrar={()=>setPropuestaAbierta(false)}/>}
      <div className="hoja-resumen"><strong>{datos.grupo.nombre}</strong><span>{datos.total_buses} buses · {datos.fechas.length} días</span></div>
      <div className="hoja-matriz" role="region" aria-label="Asignación de buses por frecuencia y fecha" tabIndex={0}>
        <table><caption>{datos.grupo.nombre} · {desde} al {hasta}</caption><thead><tr><th scope="col">Posición / frecuencia</th>{datos.fechas.map(d=><th scope="col" key={d}>{new Intl.DateTimeFormat('es-EC',{day:'2-digit',month:'2-digit',year:'numeric',timeZone:'UTC'}).format(new Date(d+'T12:00:00Z'))}<small>{new Intl.DateTimeFormat('es-EC',{weekday:'short',timeZone:'UTC'}).format(new Date(d+'T12:00:00Z'))}</small></th>)}</tr></thead><tbody>
          {!datos.filas.length && <tr><td colSpan={datos.fechas.length+1}>No hay frecuencias autorizadas ni asignaciones. Configura las autorizaciones en Grupos de buses.</td></tr>}
          {datos.filas.map((fila,i)=><tr key={fila.id} className={fila.tipo==='FRECUENCIA'?'hoja-operativa':'hoja-no-operativa'}>
            <th scope="row"><strong>{fila.tipo==='FRECUENCIA'?`Frecuencia ${i+1}`:fila.nombre}</strong>{fila.tipo==='FRECUENCIA'&&<><span>{fila.ruta}</span><small>{fila.codigo} · {fila.salida}{fila.llegada&&` → ${fila.llegada}`}</small>{!fila.autorizada&&<small>Histórica · sin autorización actual</small>}{!fila.activa&&<small>Frecuencia inactiva</small>}</>}</th>
            {datos.fechas.map(d=><td key={d}>{fila.celdas[d]?.length ? fila.celdas[d].map(a=><div className="hoja-bus" key={a.viaje_id||a.bus_id} title={a.detalle}><strong>Bus {a.unidad}</strong><small>{a.placa}</small>{a.salida&&<small>{a.salida} → {a.llegada}</small>}<small>{a.continua?'En tránsito':a.estado.replaceAll('_',' ').toLowerCase()}</small>{a.viaje_id && <button type="button" className="btn btn-claro" onClick={() => setViajeChofer(a.viaje_id)}>Asignar chofer</button>}{fila.tipo!=='FRECUENCIA'&&<small>{a.detalle}</small>}</div>) : <span className="hoja-vacia">{fila.tipo==='FRECUENCIA'?(fila.dias?.includes(new Date(d+'T12:00:00Z').getUTCDay()||7)?'Sin asignar':'No opera'):'—'}</span>}</td>)}
          </tr>)}
        </tbody></table>
      </div>
      <div className="hoja-leyenda">{Object.entries(datos.leyenda).map(([tipo,texto])=><p key={tipo}><strong>{tipo.replaceAll('_',' ').toLowerCase()}:</strong> {texto}</p>)}</div>
    </>}
    {manual && <Viajes integrada />}
    </> }
    {modal && <Dialogo overlayProps={{onMouseDown:e=>{if(e.target===e.currentTarget)cerrar()}}} panelProps={{'aria-labelledby':'rotacion-titulo'}}>
      <header className="modal-header"><div><h2 id="rotacion-titulo">Generación con rotación</h2><p>Distribuye los días de una frecuencia entre los buses seleccionados y respeta sus bloqueos.</p></div><button aria-label="Cerrar" disabled={ocupado} onClick={cerrar}>×</button></header>
      {error&&<p role="alert">{error}</p>}
      <form onSubmit={generar}><fieldset disabled={ocupado} className="rutas-formulario">
        <label>Frecuencia<select required value={form.frecuencia_id} onChange={e=>setForm({...form,frecuencia_id:e.target.value,bus_ids:[]})}><option value="">Selecciona…</option>{frecuencias.map(f=><option value={f.id} key={f.id}>{f.codigo} · {f.ruta} · {f.salida}</option>)}</select></label>
        {!frecuencias.length&&<p>Registra una resolución y una frecuencia activa antes de generar.</p>}
        <strong>Buses elegibles (en orden de rotación)</strong>{busesDisponibles.map(b=><label key={b.id}><span><input type="checkbox" checked={form.bus_ids.includes(b.id)} onChange={e=>setForm({...form,bus_ids:e.target.checked?[...form.bus_ids,b.id]:form.bus_ids.filter(id=>id!==b.id)})}/> {b.numero_unidad} · {b.placa} · {b.asientos_vip} VIP</span></label>)}
        {!busesDisponibles.length&&<p>{form.frecuencia_id ? 'No hay buses elegibles para esta frecuencia. Autorízala en Grupos de buses y comprueba el estado y la distribución de asientos.' : 'Selecciona una frecuencia para consultar los buses autorizados.'}</p>}
        <label>Desde<input type="date" required min={fecha()} value={form.desde} onChange={e=>setForm({...form,desde:e.target.value})}/></label><label>Hasta<input type="date" required min={form.desde} value={form.hasta} onChange={e=>setForm({...form,hasta:e.target.value})}/></label>
        <label>Minutos de cierre antes de salir<input type="number" required min="0" max="1440" value={form.minutos_cierre} onChange={e=>setForm({...form,minutos_cierre:e.target.value})}/></label>
        <p>Se aplicarán las tarifas configuradas de la frecuencia. Los precios por tramo y categoría no se introducen al generar viajes.</p>
      </fieldset><footer className="modal-footer"><button type="button" className="btn btn-claro" disabled={ocupado} onClick={cerrar}>Cancelar</button><button className="btn btn-oscuro" disabled={ocupado||!form.bus_ids.length||!form.frecuencia_id}>{ocupado?'Generando…':'Generar y publicar'}</button></footer></form>
    </Dialogo>}
  </section>
}
