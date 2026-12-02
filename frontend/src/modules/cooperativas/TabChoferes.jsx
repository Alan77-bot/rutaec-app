import { useCallback, useEffect, useMemo, useState } from 'react'
import Dialogo from '../../components/ui/Dialogo'
import Icon from '../../components/Icon'
import { useApp } from '../../context/AppContext'
import { choferesService } from './services/choferes.service'
import './TabChoferes.css'

const VACIO = { nombres: '', apellidos: '', correo: '', numero_documento: '', telefono: '', clave: '' }

// Mismas reglas que valida el backend, para avisar antes de enviar.
function validar(f) {
  const errores = {}
  if (!f.nombres.trim()) errores.nombres = 'Escribe los nombres.'
  if (!f.apellidos.trim()) errores.apellidos = 'Escribe los apellidos.'
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(f.correo.trim())) errores.correo = 'El correo no es válido.'
  if (!/^\d{10}$/.test(f.numero_documento)) errores.numero_documento = 'La cédula tiene 10 dígitos.'
  if (!/^09\d{8}$/.test(f.telefono)) errores.telefono = 'Empieza con 09 y tiene 10 dígitos.'
  if (f.clave.length < 12) errores.clave = 'Usa al menos 12 caracteres.'
  return errores
}

function fuerza(clave) {
  const puntos = [clave.length >= 12, /[A-Z]/.test(clave) && /[a-z]/.test(clave), /\d/.test(clave), /[^A-Za-z0-9]/.test(clave), clave.length >= 16].filter(Boolean).length
  return [{ texto: 'Muy débil', nivel: 0 }, { texto: 'Débil', nivel: 1 }, { texto: 'Aceptable', nivel: 2 }, { texto: 'Buena', nivel: 3 }, { texto: 'Fuerte', nivel: 4 }, { texto: 'Excelente', nivel: 5 }][puntos]
}

const iniciales = c => `${c.nombres[0] ?? ''}${c.apellidos[0] ?? ''}`.toUpperCase()

function Campo({ id, etiqueta, error, children, ayuda }) {
  return (
    <div className={`tc-campo${error ? ' tc-campo--error' : ''}`}>
      <label htmlFor={id}>{etiqueta}</label>
      {children}
      {error ? <small id={`${id}-error`} role="alert">{error}</small> : ayuda && <small>{ayuda}</small>}
    </div>
  )
}

export default function TabChoferes() {
  const { avisar } = useApp()
  const [choferes, setChoferes] = useState([])
  const [cargando, setCargando] = useState(true)
  const [error, setError] = useState('')
  const [buscar, setBuscar] = useState('')
  const [filtro, setFiltro] = useState('todos')
  const [nuevo, setNuevo] = useState(null)
  const [errores, setErrores] = useState({})
  const [verClave, setVerClave] = useState(false)
  const [guardando, setGuardando] = useState(false)
  const [errorForm, setErrorForm] = useState('')
  const [estado, setEstado] = useState(null)

  const cargar = useCallback(async () => {
    setCargando(true)
    try {
      setChoferes(await choferesService.listar())
      setError('')
    } catch (e) {
      setError(e.message)
    } finally {
      setCargando(false)
    }
  }, [])

  useEffect(() => { cargar() }, [cargar])

  const resumen = useMemo(() => ({
    total: choferes.length,
    activos: choferes.filter(c => c.activo).length,
    pendientes: choferes.filter(c => !c.correo_verificado).length,
    inactivos: choferes.filter(c => !c.activo).length,
  }), [choferes])

  const visibles = choferes.filter(c => {
    const q = buscar.trim().toLowerCase()
    const coincide = !q || `${c.nombres} ${c.apellidos} ${c.correo} ${c.numero_documento}`.toLowerCase().includes(q)
    return coincide && (filtro === 'todos' || (filtro === 'activos' ? c.activo : !c.activo))
  })

  const cambiar = (campo, valor) => {
    setNuevo(actual => ({ ...actual, [campo]: valor }))
    if (errores[campo]) setErrores(actual => ({ ...actual, [campo]: undefined }))
  }

  const registrar = async evento => {
    evento.preventDefault()
    const encontrados = validar(nuevo)
    setErrores(encontrados)
    if (Object.keys(encontrados).length) return
    setGuardando(true)
    setErrorForm('')
    try {
      await choferesService.registrar({ ...nuevo, nombres: nuevo.nombres.trim(), apellidos: nuevo.apellidos.trim(), correo: nuevo.correo.trim() })
      setNuevo(null)
      avisar('Chofer registrado. Debe verificar su correo al primer ingreso.')
      await cargar()
    } catch (e) {
      setErrorForm(e.message)
    } finally {
      setGuardando(false)
    }
  }

  const confirmarEstado = async () => {
    const c = estado
    setGuardando(true)
    try {
      await choferesService.cambiarEstado(c.id, !c.activo)
      setEstado(null)
      avisar(c.activo ? `${c.nombres} ya no puede ingresar.` : `${c.nombres} vuelve a estar activo.`)
      await cargar()
    } catch (e) {
      setErrorForm(e.message)
    } finally {
      setGuardando(false)
    }
  }

  const nivel = nuevo ? fuerza(nuevo.clave) : null

  return (
    <section className="tc" aria-labelledby="tc-titulo">
      <header className="tc-cab">
        <div>
          <h2 id="tc-titulo">Equipo de choferes</h2>
          <p>Los choferes validan los boletos al subir al bus. Su cuenta solo da acceso a su panel y a su perfil.</p>
        </div>
        <button type="button" className="btn btn-oscuro tc-nuevo" onClick={() => { setNuevo(VACIO); setErrores({}); setErrorForm(''); setVerClave(false) }}>
          <Icon n="plus" size={18} /> Registrar chofer
        </button>
      </header>

      <div className="tc-kpis">
        <div><Icon n="users" /><strong>{resumen.total}</strong><span>choferes</span></div>
        <div className="tc-kpi--verde"><Icon n="check" /><strong>{resumen.activos}</strong><span>activos</span></div>
        <div className="tc-kpi--ambar"><Icon n="mail" /><strong>{resumen.pendientes}</strong><span>sin verificar su correo</span></div>
        <div className="tc-kpi--azul"><Icon n="lock" /><strong>{resumen.inactivos}</strong><span>inactivos</span></div>
      </div>

      <div className="tc-herramientas">
        <label className="tc-buscar">
          <Icon n="search" size={18} />
          <input type="search" value={buscar} onChange={e => setBuscar(e.target.value)} placeholder="Buscar por nombre, correo o cédula" aria-label="Buscar chofer" />
        </label>
        <div className="tc-segmentos" role="group" aria-label="Filtrar choferes">
          {['todos', 'activos', 'inactivos'].map(f => (
            <button key={f} type="button" aria-pressed={filtro === f} className={filtro === f ? 'activo' : ''} onClick={() => setFiltro(f)}>{f[0].toUpperCase() + f.slice(1)}</button>
          ))}
        </div>
      </div>

      {error && <p className="tc-error" role="alert">{error}</p>}

      {cargando && !choferes.length ? (
        <div className="tc-lista">{Array.from({ length: 3 }, (_, i) => <div key={i} className="tc-tarjeta tc-tarjeta--esqueleto" />)}</div>
      ) : visibles.length === 0 ? (
        <div className="tc-vacio">
          <span><Icon n="bus" size={34} /></span>
          <h3>{choferes.length ? 'Ningún chofer coincide' : 'Todavía no registras choferes'}</h3>
          <p>{choferes.length ? 'Prueba con otra búsqueda o filtro.' : 'Registra a tu primer chofer para que tenga su propia cuenta de acceso.'}</p>
        </div>
      ) : (
        <div className="tc-lista">
          {visibles.map((c, i) => (
            <article key={c.id} className={`tc-tarjeta${c.activo ? '' : ' tc-tarjeta--inactiva'}`} style={{ '--tc-retraso': `${i * 50}ms` }}>
              <span className="tc-avatar" aria-hidden="true">{iniciales(c)}</span>
              <div className="tc-datos">
                <strong>{c.nombres} {c.apellidos}</strong>
                <small>{c.correo}</small>
                <small>Cédula {c.numero_documento} · {c.telefono}</small>
              </div>
              <div className="tc-etiquetas">
                <span className={`tc-chip ${c.activo ? 'tc-chip--verde' : 'tc-chip--gris'}`}>{c.activo ? 'Activo' : 'Inactivo'}</span>
                <span className={`tc-chip ${c.correo_verificado ? 'tc-chip--azul' : 'tc-chip--ambar'}`}>{c.correo_verificado ? 'Correo verificado' : 'Verificación pendiente'}</span>
              </div>
              <button type="button" className={`btn ${c.activo ? 'btn-claro' : 'btn-oscuro'} tc-estado`} onClick={() => { setEstado(c); setErrorForm('') }}>
                {c.activo ? 'Desactivar' : 'Activar'}
              </button>
            </article>
          ))}
        </div>
      )}

      {nuevo && (
        <Dialogo
          overlayProps={{ onMouseDown: e => { if (e.target === e.currentTarget && !guardando) setNuevo(null) } }}
          panelProps={{ className: 'tc-modal', 'aria-labelledby': 'tc-modal-titulo' }}
        >
          <button type="button" className="modal-x" aria-label="Cerrar registro" onClick={() => setNuevo(null)} disabled={guardando}><Icon n="x" /></button>
          <div className="tc-modal-cab">
            <span className="tc-modal-icono" aria-hidden="true"><Icon n="user" size={26} /></span>
            <div>
              <h3 id="tc-modal-titulo">Registrar chofer</h3>
              <p>Se crea su cuenta de acceso. Al primer ingreso deberá confirmar su correo con un código.</p>
            </div>
          </div>
          <form className="tc-form" onSubmit={registrar} noValidate>
            <Campo id="tc-nombres" etiqueta="Nombres" error={errores.nombres}>
              <input id="tc-nombres" value={nuevo.nombres} onChange={e => cambiar('nombres', e.target.value)} maxLength={100} autoComplete="off" aria-invalid={!!errores.nombres} />
            </Campo>
            <Campo id="tc-apellidos" etiqueta="Apellidos" error={errores.apellidos}>
              <input id="tc-apellidos" value={nuevo.apellidos} onChange={e => cambiar('apellidos', e.target.value)} maxLength={100} autoComplete="off" aria-invalid={!!errores.apellidos} />
            </Campo>
            <Campo id="tc-correo" etiqueta="Correo electrónico" error={errores.correo} ayuda="Con este correo inicia sesión.">
              <input id="tc-correo" type="email" value={nuevo.correo} onChange={e => cambiar('correo', e.target.value)} maxLength={254} autoComplete="off" aria-invalid={!!errores.correo} />
            </Campo>
            <Campo id="tc-cedula" etiqueta="Cédula" error={errores.numero_documento}>
              <input id="tc-cedula" inputMode="numeric" value={nuevo.numero_documento} onChange={e => cambiar('numero_documento', e.target.value.replace(/\D/g, '').slice(0, 10))} aria-invalid={!!errores.numero_documento} />
            </Campo>
            <Campo id="tc-telefono" etiqueta="Celular" error={errores.telefono}>
              <input id="tc-telefono" inputMode="tel" value={nuevo.telefono} onChange={e => cambiar('telefono', e.target.value.replace(/\D/g, '').slice(0, 10))} placeholder="09XXXXXXXX" aria-invalid={!!errores.telefono} />
            </Campo>
            <Campo id="tc-clave" etiqueta="Contraseña inicial" error={errores.clave}>
              <div className="tc-clave">
                <input id="tc-clave" type={verClave ? 'text' : 'password'} value={nuevo.clave} onChange={e => cambiar('clave', e.target.value)} autoComplete="new-password" aria-invalid={!!errores.clave} />
                <button type="button" onClick={() => setVerClave(v => !v)} aria-label={verClave ? 'Ocultar contraseña' : 'Mostrar contraseña'}><Icon n={verClave ? 'eyeoff' : 'eye'} size={18} /></button>
              </div>
              {nuevo.clave && (
                <div className={`tc-fuerza tc-fuerza--${nivel.nivel}`} aria-live="polite">
                  <span><i /><i /><i /><i /><i /></span><small>{nivel.texto}</small>
                </div>
              )}
            </Campo>
            {errorForm && <p className="tc-error tc-form-ancho" role="alert">{errorForm}</p>}
            <div className="tc-acciones tc-form-ancho">
              <button type="button" className="btn btn-claro" onClick={() => setNuevo(null)} disabled={guardando}>Cancelar</button>
              <button type="submit" className="btn btn-oscuro" disabled={guardando}>{guardando ? 'Registrando…' : 'Registrar chofer'}</button>
            </div>
          </form>
        </Dialogo>
      )}

      {estado && (
        <Dialogo
          overlayProps={{ onMouseDown: e => { if (e.target === e.currentTarget && !guardando) setEstado(null) } }}
          panelProps={{ className: 'tc-modal tc-modal--corto', 'aria-labelledby': 'tc-estado-titulo' }}
        >
          <button type="button" className="modal-x" aria-label="Cerrar" onClick={() => setEstado(null)} disabled={guardando}><Icon n="x" /></button>
          <span className={`tc-modal-icono ${estado.activo ? 'tc-modal-icono--rojo' : ''}`} aria-hidden="true"><Icon n={estado.activo ? 'lock' : 'check'} size={26} /></span>
          <h3 id="tc-estado-titulo">{estado.activo ? 'Desactivar' : 'Activar'} a {estado.nombres} {estado.apellidos}</h3>
          <p>{estado.activo ? 'Se cerrarán sus sesiones abiertas y no podrá volver a ingresar. Sus datos se conservan.' : 'Podrá volver a ingresar con su cuenta de chofer.'}</p>
          {errorForm && <p className="tc-error" role="alert">{errorForm}</p>}
          <div className="tc-acciones">
            <button type="button" className="btn btn-claro" onClick={() => setEstado(null)} disabled={guardando}>Cancelar</button>
            <button type="button" className={`btn ${estado.activo ? 'btn-danger' : 'btn-oscuro'}`} onClick={confirmarEstado} disabled={guardando}>{estado.activo ? 'Sí, desactivar' : 'Sí, activar'}</button>
          </div>
        </Dialogo>
      )}
    </section>
  )
}
