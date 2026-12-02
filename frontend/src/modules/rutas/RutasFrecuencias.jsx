import { useCallback, useEffect, useState } from 'react'
import Dialogo from '../../components/ui/Dialogo'
import { useApp } from '../../context/AppContext'
import { rutasService } from './services/rutas.service'
import { horariosService } from '../horarios/services/horarios.service'
import { horaLlegada } from '../horarios/horaLlegada'
import './RutasFrecuencias.css'
import TarifasFrecuencia from '../horarios/TarifasFrecuencia'

const DIAS = ['Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb', 'Dom']
const vacio = () => ({ ruta_id: '', nombre: '', paradas: [{ terminal_id: '', minutos_desde_origen: 0 }, { terminal_id: '', minutos_desde_origen: '' }], codigo: '', resolucion_id: '', hora_salida: '', dias: [1, 2, 3, 4, 5] })
const duracionTexto = minutos => {
  const n = Number(minutos)
  if (!Number.isFinite(n) || n <= 0) return 'Sin duración'
  return [Math.floor(n / 60) ? `${Math.floor(n / 60)} h` : '', n % 60 ? `${n % 60} min` : ''].filter(Boolean).join(' ')
}

export default function RutasFrecuencias({ integrada = false, onTotalChange }) {
  const { ejecutar, sesion } = useApp()
  const [datos, setDatos] = useState({ rutas: [], frecuencias: [], terminales: [], resoluciones: [] })
  const [cargando, setCargando] = useState(true)
  const [error, setError] = useState('')
  const [form, setForm] = useState(null)
  const [errorForm, setErrorForm] = useState('')
  const [guardando, setGuardando] = useState(false)
  const [busqueda, setBusqueda] = useState('')
  const [origenFiltro, setOrigenFiltro] = useState('')
  const [destinoFiltro, setDestinoFiltro] = useState('')
  const [estadoFiltro, setEstadoFiltro] = useState('todos')
  const [eliminar, setEliminar] = useState(null)
  const [errorEliminar, setErrorEliminar] = useState('')
  const [tarifaFrecuencia, setTarifaFrecuencia] = useState(null)
  const cargar = useCallback(async () => {
    try {
      const [rutas, frecuencias, terminales, resoluciones] = await Promise.all([
        rutasService.listarRutas(), rutasService.listarServicios(), rutasService.listarTerminales(), horariosService.listarResoluciones(),
      ])
      setDatos({ rutas, frecuencias: frecuencias.filter(f => f.cooperativa_id === sesion.coopId), terminales, resoluciones }); setError('')
    } catch (e) { setError(e.message) } finally { setCargando(false) }
  }, [sesion.coopId])
  useEffect(() => { cargar() }, [cargar])
  useEffect(() => { onTotalChange?.(datos.frecuencias.length) }, [datos.frecuencias.length, onTotalChange])
  const abrir = (f) => {
    const ruta = datos.rutas.find(r => r.id === f?.ruta_id)
    setForm(f ? { ...f, nombre: ruta?.nombre ?? '', paradas: ruta?.paradas.map(p => ({ ...p })) ?? [] } : vacio())
    setErrorForm('')
  }
  const elegirRuta = (id) => {
    const ruta = datos.rutas.find(r => r.id === id)
    setForm(f => ({ ...f, ruta_id: id, nombre: ruta?.nombre ?? '', paradas: ruta?.paradas.map(p => ({ ...p })) ?? vacio().paradas }))
  }
  const protegida = !!form?.ruta_id && datos.frecuencias.some(f => f.ruta_id === form.ruta_id)
  const cambiarParada = (indice, campo, valor) => setForm(f => ({ ...f, paradas: f.paradas.map((p, i) => i === indice ? { ...p, [campo]: valor } : p) }))
  const cerrar = () => { if (!guardando) setForm(null) }
  async function guardar(e) {
    e.preventDefault()
    if (guardando) return
    setGuardando(true); setErrorForm('')
    try {
      const entrada = {
        ...(form.ruta_id ? { ruta_id: form.ruta_id } : {}),
        ruta: { nombre: form.nombre.trim(), paradas: form.paradas.map(p => ({ ...p, minutos_desde_origen: Number(p.minutos_desde_origen) })) },
        frecuencia: { resolucion_id: form.resolucion_id, hora_salida: form.hora_salida, dias: form.dias, ...(form.id ? { activa: form.activa } : {}) },
      }
      const resultado = await ejecutar(() => rutasService.guardarServicio(entrada, form.id), 'Recorrido y frecuencia guardados.')
      if (resultado.ok) { setForm(null); await cargar() }
      else setErrorForm(resultado.error?.message || 'No se pudo guardar. Revisa los datos e inténtalo de nuevo.')
    } finally { setGuardando(false) }
  }
  async function alternar(f) {
    if (guardando) return
    setGuardando(true)
    try {
      const resultado = await ejecutar(() => horariosService.actualizarFrecuencia(f.id, { ...f, activa: !f.activa }), f.activa ? 'Frecuencia desactivada.' : 'Frecuencia activada.')
      if (resultado.ok) await cargar()
    } finally { setGuardando(false) }
  }
  async function alternarRuta(ruta) {
    if (guardando) return
    setGuardando(true)
    try {
      const resultado = await ejecutar(() => rutasService.actualizarRuta(ruta.id, { activa: !ruta.activa }), ruta.activa ? 'Recorrido desactivado.' : 'Recorrido activado.')
      if (resultado.ok) await cargar()
    } finally { setGuardando(false) }
  }
  async function confirmarEliminacion() {
    if (guardando || !eliminar) return
    setGuardando(true); setErrorEliminar('')
    try {
      const resultado = await ejecutar(() => rutasService.eliminarRegistro(eliminar.tipo, eliminar.id), 'Registro sin uso eliminado.')
      if (resultado.ok) { setEliminar(null); await cargar() }
      else setErrorEliminar(resultado.error?.message || 'No se pudo eliminar.')
    } finally { setGuardando(false) }
  }
  const pedirEliminar = (tipo, registro) => { setEliminar({ tipo, id: registro.id, nombre: registro.nombre || registro.codigo }); setErrorEliminar('') }
  const nuevaEnRuta = ruta => { abrir(); setForm({ ...vacio(), ruta_id: ruta.id, nombre: ruta.nombre, paradas: ruta.paradas.map(p => ({ ...p })) }) }
  const Titulo = integrada ? 'h2' : 'h1'
  const ciudades = [...new Set(datos.rutas.flatMap(r => [r.origen || r.paradas[0]?.ciudad, r.destino || r.paradas.at(-1)?.ciudad]).filter(Boolean))].sort()
  const rutasVisibles = datos.rutas.map(ruta => {
    const frecuencias = datos.frecuencias.filter(f => f.ruta_id === ruta.id)
    const coincideRuta = `${ruta.nombre} ${ruta.paradas.map(p => p.ciudad).join(' ')}`.toLocaleLowerCase().includes(busqueda.toLocaleLowerCase())
    return { ...ruta, coincideRuta, todas: frecuencias, horarios: frecuencias.filter(f => (coincideRuta || `${f.codigo} ${f.resolucion}`.toLocaleLowerCase().includes(busqueda.toLocaleLowerCase())) && (estadoFiltro === 'todos' || f.activa === (estadoFiltro === 'activas'))) }
  }).filter(r => (!origenFiltro || (r.origen || r.paradas[0]?.ciudad) === origenFiltro) && (!destinoFiltro || (r.destino || r.paradas.at(-1)?.ciudad) === destinoFiltro) && (r.horarios.length || (!r.todas.length && estadoFiltro === 'todos' && r.coincideRuta)))
  const ciudadesForm = form?.paradas.map(p => datos.terminales.find(t => t.id === p.terminal_id)?.ciudades.nombre || p.ciudad || '') || []
  const normalizar = texto => texto.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLocaleLowerCase()
  const nombreDiferente = form?.nombre.trim() && ciudadesForm[0] && ciudadesForm.at(-1) && [ciudadesForm[0], ciudadesForm.at(-1)].some(c => !normalizar(form.nombre).includes(normalizar(c)))
  return <section className={(integrada ? '' : 'contenedor ') + 'gestion-rutas rf-gestion'}>
    <div className="rf-cabecera"><div><Titulo>Rutas y frecuencias</Titulo><p>Organiza tus recorridos y horarios de salida.</p></div><button className="btn btn-oscuro" disabled={cargando || !!error} onClick={() => abrir()}>Nueva ruta y frecuencia</button></div>
    <div className="rf-indicadores"><span><b>{datos.rutas.length}</b> rutas</span><span><b>{datos.frecuencias.filter(f => f.activa).length}</b> frecuencias activas</span><span><b>{datos.rutas.filter(r => !datos.frecuencias.some(f => f.ruta_id === r.id)).length}</b> rutas sin horarios</span></div>
    <div className="rf-filtros"><label>Buscar<input type="search" placeholder="Ruta, código o resolución" value={busqueda} onChange={e => setBusqueda(e.target.value)} /></label><label>Origen<select value={origenFiltro} onChange={e => setOrigenFiltro(e.target.value)}><option value="">Todos los orígenes</option>{ciudades.map(c => <option key={c}>{c}</option>)}</select></label><label>Destino<select value={destinoFiltro} onChange={e => setDestinoFiltro(e.target.value)}><option value="">Todos los destinos</option>{ciudades.map(c => <option key={c}>{c}</option>)}</select></label><label>Frecuencias<select value={estadoFiltro} onChange={e => setEstadoFiltro(e.target.value)}><option value="todos">Todas</option><option value="activas">Activas</option><option value="inactivas">Inactivas</option></select></label>{(busqueda || origenFiltro || destinoFiltro || estadoFiltro !== 'todos') && <button className="btn btn-claro" onClick={() => { setBusqueda(''); setOrigenFiltro(''); setDestinoFiltro(''); setEstadoFiltro('todos') }}>Limpiar filtros</button>}</div>
    {error && <p role="alert">{error} <button className="btn btn-claro" onClick={cargar}>Reintentar</button></p>}
    {cargando && <p role="status">Cargando recorridos…</p>}
    {!cargando && !error && !rutasVisibles.length && <div className="panel"><p role="status">{datos.rutas.length ? 'No hay coincidencias.' : 'Crea tu primera ruta y su horario de salida.'}</p></div>}
    <div className="rf-lista">{rutasVisibles.map(ruta => <article className="rf-ruta" key={ruta.id}><header><div><h3>{ruta.origen || ruta.paradas[0]?.ciudad} <span aria-hidden="true">→</span> {ruta.destino || ruta.paradas.at(-1)?.ciudad}</h3><p>{ruta.nombre}</p><div className="rf-meta"><span>{duracionTexto(ruta.paradas.at(-1)?.minutos_desde_origen)}</span><span>{Math.max(0, ruta.paradas.length - 2)} paradas intermedias</span><span className={'rf-estado ' + (ruta.activa ? 'activa' : 'inactiva')}>Ruta {ruta.activa ? 'activa' : 'inactiva'}</span></div></div><div className="rf-acciones"><button className="btn btn-oscuro" disabled={guardando || !ruta.activa} onClick={() => nuevaEnRuta(ruta)}>Añadir horario</button><button className="btn btn-claro" disabled={guardando} onClick={() => alternarRuta(ruta)}>{ruta.activa ? 'Desactivar ruta' : 'Activar ruta'}</button>{!ruta.todas.length && <button className="btn btn-claro rf-peligro" onClick={() => pedirEliminar('ruta', ruta)} disabled={guardando}>Eliminar ruta</button>}</div></header>
      {Number(ruta.paradas.at(-1)?.minutos_desde_origen) > 1440 && <p className="rf-aviso" role="status">Duración superior a 24 h. Revisa los minutos acumulados del recorrido.</p>}
      <details className="rf-detalle"><summary>Ver recorrido y horarios ({ruta.horarios.length})</summary><ol className="rf-linea">{ruta.paradas.map((p, i) => <li key={i}><b>{p.ciudad}</b><span>{p.terminal}</span><small>{i ? duracionTexto(p.minutos_desde_origen) + ' desde el origen' : 'Inicio · 0 min'}</small></li>)}</ol>
        {!ruta.horarios.length ? <p className="rf-sin-horarios">Esta ruta todavía no tiene horarios.</p> : <div className="rf-horarios">{ruta.horarios.map(f => <section key={f.id} className="rf-horario"><div><span className="rf-etiqueta">Salida → Llegada estimada</span><strong className="rf-horas">{f.hora_salida} <span>→</span> {horaLlegada(f.hora_salida, ruta.paradas)}</strong><small>{f.codigo}</small></div><div className="rf-dias" aria-label="Días de operación">{DIAS.map((dia, i) => <span key={dia} className={f.dias.includes(i + 1) ? 'opera' : ''} aria-label={dia + (f.dias.includes(i + 1) ? ': opera' : ': no opera')}>{dia}</span>)}</div><div><span className={'rf-estado ' + (f.activa ? 'activa' : 'inactiva')}>{f.activa ? 'Activa' : 'Inactiva'}</span><small>Resolución {f.resolucion}</small></div><div className="rf-acciones"><button className="btn btn-claro" disabled={guardando} onClick={() => setTarifaFrecuencia(f)}>Tarifas</button><button className="btn btn-claro" disabled={guardando} onClick={() => abrir(f)}>Editar horario</button><button className="btn btn-claro" disabled={guardando} onClick={() => alternar(f)}>{f.activa ? 'Desactivar' : 'Activar'}</button>{f.puede_eliminar !== false && <button className="btn btn-claro rf-peligro" disabled={guardando} onClick={() => pedirEliminar('frecuencia', f)}>Eliminar frecuencia</button>}</div></section>)}</div>}
      </details></article>)}</div>
    {form && <Dialogo overlayProps={{ onMouseDown: e => { if (e.target === e.currentTarget) cerrar() } }} panelProps={{ 'aria-labelledby': 'servicio-titulo' }}>
      <header className="modal-header"><div><h2 id="servicio-titulo">{form.id ? 'Editar horario' : 'Nueva ruta y frecuencia'}</h2></div><button type="button" aria-label="Cerrar" disabled={guardando} onClick={cerrar}>×</button></header>
      <form onSubmit={guardar}>{errorForm && <p role="alert" className="auth-aviso">{errorForm}</p>}
        <fieldset className="rutas-formulario" disabled={guardando}>
          {!form.id && <label>Recorrido<select value={form.ruta_id} onChange={e => elegirRuta(e.target.value)}><option value="">Crear un recorrido nuevo</option><optgroup label="Usar un recorrido existente">{datos.rutas.filter(r => r.activa).map(r => <option key={r.id} value={r.id}>{r.nombre}</option>)}</optgroup></select></label>}
          <label>Nombre del recorrido<input required maxLength={150} value={form.nombre} onChange={e => setForm({ ...form, nombre: e.target.value })} placeholder="Ambato – Latacunga" /></label>
          {nombreDiferente && <p className="rf-aviso" role="status">El recorrido seleccionado es {ciudadesForm[0]} → {ciudadesForm.at(-1)}. Comprueba que el nombre lo identifique correctamente.</p>}
          {protegida && <div className="rf-protegida"><b>Recorrido registrado</b><p>{form.paradas.map(p => p.ciudad || datos.terminales.find(t => t.id === p.terminal_id)?.ciudades.nombre).join(' → ')}</p><small>Las paradas se conservan porque la ruta ya tiene frecuencias. Para cambiar el recorrido, crea una ruta nueva.</small></div>}
          {!protegida && <fieldset className="rf-recorrido-form"><legend>Recorrido y paradas</legend><p>Indica el tiempo acumulado desde la salida para cada parada.</p>
            {form.paradas.map((p, i) => <section className="ruta-parada" key={i}><strong>{i === 0 ? 'Origen' : i === form.paradas.length - 1 ? 'Destino' : `Parada ${i}`}</strong>
              <label>Ciudad y terminal<select required value={p.terminal_id} onChange={e => cambiarParada(i, 'terminal_id', e.target.value)}><option value="">Selecciona…</option>{datos.terminales.map(t => <option key={t.id} value={t.id} disabled={form.paradas.some((p, j) => j !== i && p.terminal_id === t.id)}>{t.ciudades.nombre} · {t.nombre}</option>)}</select></label>
              {i === 0 ? <span className="rf-inicio">Inicio · 0 min</span> : <label>Minutos desde el origen<input type="number" required min={Number(form.paradas[i - 1].minutos_desde_origen) + 1} step="1" value={p.minutos_desde_origen} onChange={e => cambiarParada(i, 'minutos_desde_origen', e.target.value)} /></label>}
              {i > 0 && i < form.paradas.length - 1 && <button type="button" className="btn btn-claro" onClick={() => setForm(f => ({ ...f, paradas: f.paradas.filter((_, j) => j !== i) }))}>Quitar parada</button>}
            </section>)}
            <button type="button" className="btn btn-claro" onClick={() => setForm(f => ({ ...f, paradas: [...f.paradas.slice(0, -1), { terminal_id: '', minutos_desde_origen: '' }, f.paradas.at(-1)] }))}>Agregar parada intermedia</button>
          </fieldset>}
          {Number(form.paradas.at(-1)?.minutos_desde_origen) > 1440 && <p className="rf-aviso" role="status">La duración supera 24 horas. Comprueba que ingresaste minutos acumulados y no una hora.</p>}
          <h3>Horario y autorización</h3>
          <label>Código de frecuencia<input readOnly value={form.id ? form.codigo : 'Automático al guardar'} /><small>Identificador permanente asignado por el sistema.</small></label>
          <label>Resolución<select required value={form.resolucion_id} onChange={e => setForm({ ...form, resolucion_id: e.target.value })}><option value="">Selecciona una resolución…</option>{datos.resoluciones.map(r => <option key={r.id} value={r.id}>{r.numero} ({r.autoridad})</option>)}</select></label>
          {!datos.resoluciones.length && <p role="status">Registra primero una resolución en el apartado Resoluciones de tu cooperativa.</p>}
          <label>Salida<input required type="time" value={form.hora_salida} onChange={e => setForm({ ...form, hora_salida: e.target.value })} /></label>
          <label>Llegada estimada<input readOnly value={horaLlegada(form.hora_salida, form.paradas)} placeholder="Completa la salida y la duración" /></label>
          <fieldset><legend>Días de operación</legend><div className="acciones">{DIAS.map((dia, i) => <label key={dia}><input type="checkbox" checked={form.dias.includes(i + 1)} onChange={() => setForm(f => ({ ...f, dias: f.dias.includes(i + 1) ? f.dias.filter(d => d !== i + 1) : [...f.dias, i + 1].sort() }))} />{dia}</label>)}</div></fieldset>
        </fieldset>
        <footer className="modal-footer"><button type="button" className="btn btn-claro" disabled={guardando} onClick={cerrar}>Cancelar</button><button className="btn btn-oscuro" disabled={guardando || !form.dias.length || !datos.resoluciones.length || !datos.terminales.length}>{guardando ? 'Guardando…' : 'Guardar recorrido y frecuencia'}</button></footer>
      </form>
    </Dialogo>}
    {eliminar && <Dialogo panelProps={{ 'aria-labelledby': 'rf-eliminar-titulo' }}><header className="modal-header"><h2 id="rf-eliminar-titulo">Eliminar {eliminar.tipo === 'ruta' ? 'ruta' : 'frecuencia'}</h2></header><p>¿Eliminar «{eliminar.nombre}» definitivamente?</p><p>Solo se permite si no tiene registros asociados. Si tiene historial, utiliza Desactivar.</p>{errorEliminar && <p role="alert" className="rf-aviso">{errorEliminar}</p>}<footer className="modal-footer"><button className="btn btn-claro" disabled={guardando} onClick={() => setEliminar(null)}>Cancelar</button><button className="btn btn-oscuro" disabled={guardando} onClick={confirmarEliminacion}>{guardando ? 'Eliminando…' : 'Confirmar eliminación'}</button></footer></Dialogo>}
    {tarifaFrecuencia && <TarifasFrecuencia frecuencia={tarifaFrecuencia} onCerrar={()=>setTarifaFrecuencia(null)}/>}
  </section>
}
