import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import Icon from '../../components/Icon'
import CoopLogo from '../../components/CoopLogo'
import { fechaCorta, hoy } from '../../data/fechas'
import { colorCooperativa, enlaceBusqueda, fechaParaBuscar, resumenDias } from './destacadas.reglas'
import { obtenerDestacadas } from './destacadas.service'
import './Destacadas.css'

// Frecuencias patrocinadas de la portada (PUB-02). Es publicidad habilitada por administración,
// no un ranking: se muestra aparte de los resultados y nunca bloquea el buscador.
export default function Destacadas({ fecha, pasajeros, cooperativas }) {
  const [estado, setEstado] = useState('cargando')
  const [lista, setLista] = useState([])
  const [version, setVersion] = useState(0)

  useEffect(() => {
    const control = new AbortController()
    setEstado('cargando')
    obtenerDestacadas(control.signal)
      .then(d => { setLista(d); setEstado('listo') })
      .catch(e => { if (e.name !== 'AbortError') setEstado('error') })
    return () => control.abort()
  }, [version])

  return (
    <section className="seccion destacadas" aria-labelledby="destacadas-titulo">
      <div className="contenedor">
        <div className="destacadas-cab">
          <div>
            <p className="etiqueta">Publicidad</p>
            <h2 id="destacadas-titulo">Frecuencias patrocinadas</h2>
          </div>
          <p>Las cooperativas pagan por aparecer aquí; no es un ranking. Compara todas las salidas en el buscador.</p>
        </div>

        {estado === 'cargando' && (
          <ul className="destacadas-lista" aria-busy="true" aria-label="Cargando frecuencias patrocinadas">
            {[0, 1, 2].map(i => <li key={i} className="destacada destacada-cargando" />)}
          </ul>
        )}

        {estado === 'error' && (
          <div className="destacadas-aviso" role="status">
            <Icon n="bell" size={18} />
            <p>No pudimos cargar las frecuencias patrocinadas. La búsqueda funciona con normalidad.</p>
            <button type="button" className="btn-link" onClick={() => setVersion(v => v + 1)}>Reintentar</button>
          </div>
        )}

        {estado === 'listo' && !lista.length && (
          <div className="destacadas-aviso" role="status">
            <Icon n="search" size={18} />
            <p>Por ahora ninguna cooperativa tiene frecuencias patrocinadas. Usa el buscador para ver todas las salidas.</p>
          </div>
        )}

        {estado === 'listo' && lista.length > 0 && (
          <ul className="destacadas-lista">
            {lista.map((d, i) => {
              const viaje = fechaParaBuscar(fecha, d.dias, hoy())
              return (
                <li key={d.frecuenciaId} className="destacada" style={{ '--c': colorCooperativa(d.cooperativa.id, cooperativas), '--i': i }}>
                  <div className="destacada-cab">
                    <CoopLogo coop={{ ...d.cooperativa, color: colorCooperativa(d.cooperativa.id, cooperativas) }} size={42} />
                    <div className="destacada-coop">
                      <b>{d.cooperativa.nombre}</b>
                      {d.codigo && <small>Frecuencia {d.codigo}</small>}
                    </div>
                    <span className="chip-patrocinado">{d.etiqueta}</span>
                  </div>
                  <p className="destacada-ruta">
                    <span>{d.origen}</span>
                    <Icon n="arrow" size={16} />
                    <span>{d.destino}</span>
                  </p>
                  <p className="destacada-meta">
                    <Icon n="clock" size={14} />
                    {d.horaSalida ? `Sale ${d.horaSalida}` : 'Horario en la búsqueda'} · {resumenDias(d.dias)}
                  </p>
                  {viaje.cambiada && (
                    <p className="destacada-nota">No sale el {fechaCorta(fecha)}; te mostramos el próximo día que opera.</p>
                  )}
                  <Link className="btn btn-oscuro destacada-btn" to={enlaceBusqueda(d, viaje.fecha, pasajeros)}>
                    Ver salidas del {fechaCorta(viaje.fecha)} <Icon n="arrow" size={16} />
                  </Link>
                  <small className="destacada-pie">Sujeto a disponibilidad de asientos.</small>
                </li>
              )
            })}
          </ul>
        )}
      </div>
    </section>
  )
}
