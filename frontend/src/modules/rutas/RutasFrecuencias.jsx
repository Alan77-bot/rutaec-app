import { useCallback, useEffect, useState } from 'react'
import Dialogo from '../../components/ui/Dialogo'
import { useApp } from '../../context/AppContext'
import { rutasService } from './services/rutas.service'
import { horariosService } from '../horarios/services/horarios.service'
import { horaLlegada } from '../horarios/horaLlegada'

const DIAS = ['Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb', 'Dom']
const vacio = () => ({ ruta_id: '', nombre: '', paradas: [{ terminal_id: '', minutos_desde_origen: 0 }, { terminal_id: '', minutos_desde_origen: '' }], codigo: '', resolucion_id: '', hora_salida: '', dias: [1, 2, 3, 4, 5] })

export default function RutasFrecuencias({ integrada = false, onTotalChange }) {
  const { ejecutar, sesion } = useApp()
  const [datos, setDatos] = useState({ rutas: [], frecuencias: [], terminales: [], resoluciones: [] })
  const [cargando, setCargando] = useState(true)
  const [error, setError] = useState('')
  const [form, setForm] = useState(null)
  const [errorForm, setErrorForm] = useState('')
  const [guardando, setGuardando] = useState(false)
  const [busqueda, setBusqueda] = useState('')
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
        frecuencia: { codigo: form.codigo.trim(), resolucion_id: form.resolucion_id, hora_salida: form.hora_salida, dias: form.dias, ...(form.id ? { activa: form.activa } : {}) },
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
  const Titulo = integrada ? 'h2' : 'h1'
  const visibles = datos.frecuencias.filter(f => `${f.codigo} ${f.ruta} ${f.resolucion}`.toLocaleLowerCase().includes(busqueda.toLocaleLowerCase()))
  return <section className={integrada ? 'gestion-rutas' : 'contenedor gestion-rutas'}>
    <div className="seccion-cab izq"><Titulo>Rutas y frecuencias</Titulo><p>Recorridos, paradas y horarios de tu cooperativa en un solo lugar.</p>
      <div className="acciones"><button className="btn btn-oscuro" disabled={cargando || !!error} onClick={() => abrir()}>Nuevo recorrido y frecuencia</button>
        <label>Buscar<input type="search" placeholder="Ruta, código o resolución" value={busqueda} onChange={e => setBusqueda(e.target.value)} /></label></div>
    </div>
    {error && <p role="alert">{error} <button className="btn btn-claro" onClick={cargar}>Reintentar</button></p>}
    <div className="tabla-wrap"><table className="tabla"><thead><tr><th>Recorrido / código</th><th>Paradas</th><th>Salida</th><th>Llegada estimada</th><th>Días</th><th>Estado</th><th>Acciones</th></tr></thead>
      <tbody>{cargando ? <tr><td colSpan={7}>Cargando recorridos…</td></tr> : visibles.length === 0 ? <tr><td colSpan={7}>{busqueda ? 'No hay coincidencias.' : 'Todavía no hay frecuencias. Crea el recorrido y su primer horario.'}</td></tr> : visibles.map(f => {
        const ruta = datos.rutas.find(r => r.id === f.ruta_id)
        return <tr key={f.id}><td><b>{f.ruta}</b><small>{f.codigo} · Resolución {f.resolucion}</small></td><td>{ruta?.paradas.map(p => p.ciudad).join(' → ')}<small>{ruta?.paradas.at(-1)?.minutos_desde_origen} min</small></td><td>{f.hora_salida}</td><td>{horaLlegada(f.hora_salida, ruta?.paradas)}</td><td>{f.dias.length === 7 ? 'Todos los días' : f.dias.map(d => DIAS[d - 1]).join(', ')}</td><td>{f.activa ? 'Activa' : 'Inactiva'}</td><td><button className="btn btn-claro" disabled={guardando} onClick={() => abrir(f)}>Editar</button> <button className="btn btn-claro" disabled={guardando} onClick={() => alternar(f)}>{f.activa ? 'Desactivar' : 'Activar'}</button></td></tr>
      })}</tbody></table></div>
    {!!datos.rutas.filter(r => !datos.frecuencias.some(f => f.ruta_id === r.id)).length && <p role="status">Tienes recorridos sin horarios. Puedes elegirlos en «Usar un recorrido existente» al crear una frecuencia.</p>}
    <details className="panel" style={{ marginTop: 20 }}><summary>Recorridos registrados ({datos.rutas.length})</summary><div className="tabla-wrap"><table className="tabla"><thead><tr><th>Recorrido</th><th>Estado</th><th>Acciones</th></tr></thead><tbody>{datos.rutas.map(r => <tr key={r.id}><td>{r.nombre}<small>{r.paradas.map(p => p.ciudad).join(' → ')}</small></td><td>{r.activa ? 'Activo' : 'Inactivo'}</td><td><button className="btn btn-claro" disabled={guardando || !r.activa} onClick={() => { abrir(); setForm({ ...vacio(), ruta_id: r.id, nombre: r.nombre, paradas: r.paradas.map(p => ({ ...p })) }) }}>Añadir horario</button> <button className="btn btn-claro" disabled={guardando} onClick={() => alternarRuta(r)}>{r.activa ? 'Desactivar recorrido' : 'Activar recorrido'}</button></td></tr>)}</tbody></table></div></details>
    {form && <Dialogo overlayProps={{ onMouseDown: e => { if (e.target === e.currentTarget) cerrar() } }} panelProps={{ 'aria-labelledby': 'servicio-titulo' }}>
      <header className="modal-header"><div><h2 id="servicio-titulo">{form.id ? 'Editar recorrido y frecuencia' : 'Nuevo recorrido y frecuencia'}</h2><p>Se guardará todo junto en tu cooperativa.</p></div><button type="button" aria-label="Cerrar" disabled={guardando} onClick={cerrar}>×</button></header>
      <form onSubmit={guardar}>{errorForm && <p role="alert" className="auth-aviso">{errorForm}</p>}
        <fieldset className="rutas-formulario" disabled={guardando}>
          {!form.id && <label>Recorrido<select value={form.ruta_id} onChange={e => elegirRuta(e.target.value)}><option value="">Crear un recorrido nuevo</option><optgroup label="Usar un recorrido existente">{datos.rutas.filter(r => r.activa).map(r => <option key={r.id} value={r.id}>{r.nombre}</option>)}</optgroup></select></label>}
          <label>Nombre del recorrido<input required maxLength={150} value={form.nombre} onChange={e => setForm({ ...form, nombre: e.target.value })} placeholder="Ambato – Latacunga" /></label>
          {protegida && <p role="status">Este recorrido ya tiene frecuencias: sus paradas se conservan para proteger el histórico. Para otro recorrido, crea uno nuevo.</p>}
          <fieldset disabled={protegida}><legend>Origen, paradas y destino</legend><p>Los minutos son acumulados desde la salida; no son la duración de cada tramo.</p>
            {form.paradas.map((p, i) => <section className="ruta-parada" key={i}><strong>{i === 0 ? 'Origen' : i === form.paradas.length - 1 ? 'Destino' : `Parada ${i}`}</strong>
              <label>Ciudad y terminal<select required value={p.terminal_id} onChange={e => cambiarParada(i, 'terminal_id', e.target.value)}><option value="">Selecciona…</option>{datos.terminales.map(t => <option key={t.id} value={t.id} disabled={form.paradas.some((p, j) => j !== i && p.terminal_id === t.id)}>{t.ciudades.nombre} · {t.nombre}</option>)}</select></label>
              <label>Minutos desde el origen<input type="number" required min={i ? Number(form.paradas[i - 1].minutos_desde_origen) + 1 : 0} step="1" disabled={i === 0} value={p.minutos_desde_origen} onChange={e => cambiarParada(i, 'minutos_desde_origen', e.target.value)} /></label>
              {i > 0 && i < form.paradas.length - 1 && <button type="button" className="btn btn-claro" onClick={() => setForm(f => ({ ...f, paradas: f.paradas.filter((_, j) => j !== i) }))}>Quitar parada</button>}
            </section>)}
            <button type="button" className="btn btn-claro" onClick={() => setForm(f => ({ ...f, paradas: [...f.paradas.slice(0, -1), { terminal_id: '', minutos_desde_origen: '' }, f.paradas.at(-1)] }))}>Agregar parada intermedia</button>
          </fieldset>
          <label>Código de frecuencia<input required maxLength={30} value={form.codigo} onChange={e => setForm({ ...form, codigo: e.target.value })} placeholder="AMB-LAT-2330" /></label>
          <label>Resolución<select required value={form.resolucion_id} onChange={e => setForm({ ...form, resolucion_id: e.target.value })}><option value="">Selecciona una resolución…</option>{datos.resoluciones.map(r => <option key={r.id} value={r.id}>{r.numero} ({r.autoridad})</option>)}</select></label>
          {!datos.resoluciones.length && <p role="status">Registra primero una resolución en el apartado Resoluciones de tu cooperativa.</p>}
          <label>Salida<input required type="time" value={form.hora_salida} onChange={e => setForm({ ...form, hora_salida: e.target.value })} /></label>
          <label>Llegada estimada<input readOnly value={horaLlegada(form.hora_salida, form.paradas)} placeholder="Completa la salida y la duración" /></label>
          <fieldset><legend>Días de operación</legend><div className="acciones">{DIAS.map((dia, i) => <label key={dia}><input type="checkbox" checked={form.dias.includes(i + 1)} onChange={() => setForm(f => ({ ...f, dias: f.dias.includes(i + 1) ? f.dias.filter(d => d !== i + 1) : [...f.dias, i + 1].sort() }))} />{dia}</label>)}</div></fieldset>
        </fieldset>
        <footer className="modal-footer"><button type="button" className="btn btn-claro" disabled={guardando} onClick={cerrar}>Cancelar</button><button className="btn btn-oscuro" disabled={guardando || !form.dias.length || !datos.resoluciones.length || !datos.terminales.length}>{guardando ? 'Guardando…' : 'Guardar recorrido y frecuencia'}</button></footer>
      </form>
    </Dialogo>}
  </section>
}
