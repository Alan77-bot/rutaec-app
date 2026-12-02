import { useCallback, useEffect, useRef, useState } from 'react'
import jsQR from 'jsqr'
import { boletosService } from './services/boletos.service'

const hora = f => new Date(f).toLocaleString('es-EC', { timeZone: 'America/Guayaquil', dateStyle: 'short', timeStyle: 'short' })

export default function Abordaje() {
  const [viajes, setViajes] = useState(null), [viajeId, setViajeId] = useState('')
  const [resultado, setResultado] = useState(null), [fallo, setFallo] = useState('')
  const [camara, setCamara] = useState('apagada'), [codigo, setCodigo] = useState(''), [ocupado, setOcupado] = useState(false)
  const video = useRef(null), lienzo = useRef(null), flujo = useRef(null), bloqueo = useRef(false), ultimo = useRef({ texto: '', en: 0 })

  const cargar = useCallback(() => {
    boletosService.viajesAbordaje()
      .then(v => { setViajes(v); setViajeId(a => a || v[0]?.viaje_id || '') })
      .catch(e => { setViajes([]); setFallo(e.estado === 0 ? 'Sin conexión con el servidor. Revisa tu red.' : e.message) })
  }, [])
  useEffect(() => { cargar() }, [cargar])

  const registrar = useCallback(async texto => {
    if (!viajeId || bloqueo.current) return
    bloqueo.current = true; setOcupado(true); setFallo('')
    try { setResultado(await boletosService.abordar(texto, viajeId)); cargar() }
    catch (e) {
      // Un error de conexión no significa que el boleto sea inválido: se pide repetir.
      setResultado(null)
      setFallo(e.estado === 0 ? 'Sin conexión: el abordaje NO se registró. Vuelve a escanear cuando haya red.' : e.message)
    } finally { bloqueo.current = false; setOcupado(false) }
  }, [viajeId, cargar])

  const detener = useCallback(() => { flujo.current?.getTracks().forEach(t => t.stop()); flujo.current = null; setCamara('apagada') }, [])
  useEffect(() => detener, [detener])

  async function encender() {
    setFallo('')
    if (!navigator.mediaDevices?.getUserMedia) { setCamara('denegada'); return }
    try {
      flujo.current = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' }, audio: false })
      setCamara('activa')
    } catch { setCamara('denegada') }
  }

  useEffect(() => {
    if (camara !== 'activa' || !video.current || !flujo.current) return
    const v = video.current, c = lienzo.current.getContext('2d', { willReadFrequently: true })
    v.srcObject = flujo.current; void v.play().catch(() => undefined)
    let activo = true, marco = 0
    const leer = () => {
      if (!activo) return
      if (v.readyState === v.HAVE_ENOUGH_DATA && !bloqueo.current) {
        lienzo.current.width = v.videoWidth; lienzo.current.height = v.videoHeight
        c.drawImage(v, 0, 0)
        const q = jsQR(c.getImageData(0, 0, lienzo.current.width, lienzo.current.height).data, lienzo.current.width, lienzo.current.height)
        const ahora = Date.now()
        // El mismo QR frente a la cámara no se envía otra vez durante 4 segundos.
        if (q?.data && (q.data !== ultimo.current.texto || ahora - ultimo.current.en > 4000)) { ultimo.current = { texto: q.data, en: ahora }; void registrar(q.data) }
      }
      marco = requestAnimationFrame(leer)
    }
    marco = requestAnimationFrame(leer)
    return () => { activo = false; cancelAnimationFrame(marco) }
  }, [camara, registrar])

  function manual(e) { e.preventDefault(); if (codigo.trim()) { void registrar(codigo.trim()); setCodigo('') } }
  const viaje = viajes?.find(v => v.viaje_id === viajeId)
  const bien = resultado?.resultado === 'VALIDO'

  return <div className="contenedor"><h1>Abordaje</h1>
    <p>Elige el viaje, escanea el QR del boleto y confirma el abordaje. Para usar la cámara en el celular la página debe abrirse con HTTPS.</p>
    {fallo && <p className="auth-aviso" role="alert">{fallo}</p>}
    <section className="panel"><h2>Viaje</h2>
      {viajes === null && <p role="status">Consultando viajes…</p>}
      {viajes?.length === 0 && !fallo && <div className="estado-vacio">No hay viajes en horario de abordaje. Se habilitan 3 horas antes de la salida.</div>}
      {viajes?.length > 0 && <label>Viaje<select value={viajeId} onChange={e => { setViajeId(e.target.value); setResultado(null) }}>{viajes.map(v => <option key={v.viaje_id} value={v.viaje_id}>{v.origen} → {v.destino} · {hora(v.salida)}{v.placa ? ' · ' + v.placa : ''}</option>)}</select></label>}
      {viaje && <p>Abordados: <strong>{viaje.abordados}</strong> de {viaje.emitidos} boletos emitidos</p>}
    </section>
    {viaje && <section className="panel"><h2>Escáner</h2>
      {camara === 'activa'
        ? <><video ref={video} muted playsInline style={{ width: '100%', maxWidth: 420, borderRadius: 8 }} /><canvas ref={lienzo} hidden /><div className="acciones"><button className="btn btn-claro" onClick={detener}>Apagar cámara</button></div></>
        : <button className="btn btn-oscuro" onClick={encender}>Encender cámara</button>}
      {camara === 'denegada' && <p className="auth-aviso" role="alert">No se pudo usar la cámara (permiso denegado o la página no usa HTTPS). Concede el permiso en el navegador o escribe el código del boleto abajo.</p>}
      <form onSubmit={manual}><label>Código del boleto (8 caracteres impresos en el boleto)<input value={codigo} maxLength={40} autoComplete="off" onChange={e => setCodigo(e.target.value)} /></label><button className="btn btn-claro" disabled={ocupado || !codigo.trim()}>Confirmar código</button></form>
    </section>}
    {ocupado && <p role="status">Verificando boleto…</p>}
    {resultado && <section className="panel" role="status" aria-live="assertive" style={{ borderLeft: '6px solid ' + (bien ? '#1a7f37' : '#c62828') }}>
      <h2>{resultado.abordado ? 'Abordaje registrado' : bien ? 'Boleto válido' : 'No puede abordar'}</h2><p>{resultado.mensaje}</p>
      {resultado.boleto && <p><strong>{resultado.boleto.pasajero}</strong> · Asiento {resultado.boleto.asiento ?? '—'} · Código {resultado.boleto.codigo}</p>}
    </section>}
  </div>
}
