import { useState } from 'react'
import { matrizPorUnidad } from './matriz.unidades'

const fechaLarga = d => new Intl.DateTimeFormat('es-EC', { weekday: 'long', day: '2-digit', month: '2-digit', year: 'numeric', timeZone: 'UTC' }).format(new Date(`${d}T12:00:00Z`))
const etiquetas = { PARADA: 'Sin turno asignado', SIN_ASIGNACION: 'Sin turno asignado', DESCANSO: 'Parada / descanso', MANTENIMIENTO: 'Mantenimiento', NO_DISPONIBLE: 'No disponible' }

export default function MatrizUnidades({ datos, onSeleccionar, onDesplazar }) {
  const [busqueda, setBusqueda] = useState('')
  const unidades = matrizPorUnidad(datos)
  const buscar = busqueda.trim().toLocaleLowerCase('es')
  const visibles = unidades.filter(b => `${b.numero_unidad} ${b.placa}`.toLocaleLowerCase('es').includes(buscar))
  return <section className="hoja-cuadro" aria-labelledby="matriz-unidades-titulo">
    <header className="hoja-cuadro-cabecera">
      <div><span className="hoja-sobretitulo">Programación de flota</span><h3 id="matriz-unidades-titulo">{datos.grupo.nombre}</h3><p>{unidades.length} unidades · {datos.fechas.length} días · Hora de Ecuador continental</p></div>
      <div className="hoja-estados" aria-label="Leyenda"><span className="hoja-estado-turno">Turno asignado</span><span className="hoja-estado-descanso">Parada / descanso</span><span className="hoja-estado-mantenimiento">Mantenimiento</span></div>
    </header>
    <div className="hoja-herramientas">
      <label className="hoja-buscar"><span>Buscar unidad o placa</span><input type="search" value={busqueda} placeholder="Ej. 40 o ABC-1234" onChange={e => setBusqueda(e.target.value)} /></label>
      <div className="hoja-periodo"><button type="button" className="btn btn-claro" onClick={() => onDesplazar?.(-datos.fechas.length)} disabled={!onDesplazar} aria-label="Periodo anterior">←</button><strong>{datos.fechas[0]?.split('-').reverse().join('/')} — {datos.fechas.at(-1)?.split('-').reverse().join('/')}</strong><button type="button" className="btn btn-claro" onClick={() => onDesplazar?.(datos.fechas.length)} disabled={!onDesplazar} aria-label="Periodo siguiente">→</button></div>
    </div>
    <div className="hoja-vista-unidades" role="region" aria-label="Hoja de ruta por unidad y fecha" tabIndex={0}>
      <table><caption className="solo-lectores">Turnos y bloqueos de {datos.grupo.nombre}</caption>
        <thead><tr><th scope="col">Bus / unidad</th>{datos.fechas.map((d, i) => <th key={d} scope="col"><strong>Día {i + 1}</strong><span>{fechaLarga(d)}</span></th>)}</tr></thead>
        <tbody>{!visibles.length && <tr><td colSpan={datos.fechas.length + 1} className="hoja-sin-resultados">{unidades.length ? 'No hay unidades con ese número o placa.' : 'No hay buses en este grupo. Registra o asigna sus unidades en Flota de buses.'}</td></tr>}
          {visibles.map(bus => <tr key={bus.id}><th scope="row"><span className="hoja-unidad-nombre">Unidad #{bus.numero_unidad}</span><span className="hoja-unidad-placa">{bus.placa}</span>{bus.historico && <small>Asignación histórica</small>}</th>
            {datos.fechas.map(d => <td key={d}><div className="hoja-celda-turnos">{bus.celdas[d].map(c => c.tipo === 'VIAJE' ?
              <button type="button" key={c.id} className={`hoja-turno ${c.continua ? 'hoja-turno-transito' : ''}`} onClick={() => onSeleccionar?.(c)} aria-label={`Ver turno de unidad ${bus.numero_unidad}: ${c.ruta}, ${d}, ${c.salida}`}>
                <span className="hoja-turno-superior"><b className="hoja-hora">{c.salida}</b><span className="hoja-resolucion" title={c.resolucion || c.codigo}>{c.resolucion || c.codigo}</span></span>
                <strong className="hoja-turno-ruta">{c.ruta}</strong><span className="hoja-turno-llegada">Llega {c.llegada}{c.continua ? ' · En tránsito' : ''}</span><span className="hoja-turno-enlace">Ver turno <span aria-hidden="true">↗</span></span>
              </button> : <button type="button" key={c.id} className={`hoja-parada hoja-parada-${c.tipo.toLowerCase()}`} onClick={() => onSeleccionar?.(c)} aria-label={`${etiquetas[c.tipo] || c.tipo}, unidad ${bus.numero_unidad}, ${d}`}>
                <strong>{etiquetas[c.tipo] || c.tipo}</strong><span>{c.tipo === 'PARADA' || c.tipo === 'SIN_ASIGNACION' ? 'Registrar descanso o mantenimiento' : 'Ver y gestionar bloqueo'}</span>
              </button>)}</div></td>)}
          </tr>)}
        </tbody></table>
    </div>
    <footer className="hoja-cuadro-pie"><span>{visibles.length} de {unidades.length} unidades</span><span>Selecciona una tarjeta para ver o gestionar su turno.</span></footer>
  </section>
}
