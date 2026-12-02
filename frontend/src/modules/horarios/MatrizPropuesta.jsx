import { propuestaPorUnidad } from './rotacion.unidades'

const hora = valor => new Intl.DateTimeFormat('es-EC', { timeZone: 'America/Guayaquil', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(new Date(valor))
const salida = valor => new Intl.DateTimeFormat('es-EC', { timeZone: 'America/Guayaquil', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(new Date(valor))
const fechaLarga = d => new Intl.DateTimeFormat('es-EC', { weekday: 'short', day: '2-digit', month: '2-digit', year: 'numeric', timeZone: 'UTC' }).format(new Date(`${d}T12:00:00Z`))

export default function MatrizPropuesta({ respuesta, buses, seleccionados, ocupado, editar, publicada = false, viajes = [] }) {
  const unidades = propuestaPorUnidad(respuesta, seleccionados, buses)
  return <section className="hoja-cuadro rotacion-cuadro" aria-label="Propuesta diagonal por unidad">
    <header className="hoja-cuadro-cabecera"><div><span className="hoja-sobretitulo">{publicada ? 'Programación publicada · solo lectura' : 'Vista previa · sin publicar'}</span><h3>{respuesta.grupo.nombre}</h3><p>{publicada ? 'Asignaciones conservadas al publicar esta programación.' : 'La ruta cambia en diagonal cada día. Selecciona un turno para sustituir su bus.'}</p></div><div className="hoja-estados"><span>{publicada ? 'Turno publicado' : 'Turno propuesto'}</span><span className="hoja-estado-descanso">Parada propuesta</span><span className="rotacion-estado-conflicto">Conflicto</span></div></header>
    <div className="hoja-vista-unidades" role="region" aria-label="Propuesta diagonal editable" tabIndex={0}><table><caption className="solo-lectores">Propuesta de {respuesta.grupo.nombre}</caption><thead><tr><th scope="col">Bus / unidad</th>{respuesta.fechas.map((d, i) => <th key={d} scope="col"><strong>Día {i + 1}</strong><span>{fechaLarga(d)}</span></th>)}</tr></thead>
      <tbody>{unidades.map(bus => <tr key={bus.id}><th scope="row"><span className="hoja-unidad-nombre">Unidad #{bus.unidad}</span><span className="hoja-unidad-placa">{bus.placa}</span></th>{respuesta.fechas.map(d => <td key={d}><div className="hoja-celda-turnos">{bus.celdas[d].length ? bus.celdas[d].map(c => <button type="button" key={`${c.fecha}:${c.posicion}`} disabled={ocupado || publicada} onClick={() => {if (!publicada) editar({ fecha: c.fecha, posicion: c.posicion, bus_id: c.bus_id, motivo: c.sustitucion?.motivo || '' })}}
        className={`${c.estado === 'PARADA' || c.estado === 'NO_OPERA' ? 'hoja-parada' : 'hoja-turno'} ${c.estado === 'CONFLICTO' ? 'rotacion-tarjeta-conflicto' : ''}`} aria-label={`${publicada ? 'Turno publicado del bus' : 'Sustituir bus'} ${bus.unidad}, ${d}, posición ${c.posicion + 1}`}>
        {c.tipo === 'FRECUENCIA' ? <><span className="hoja-turno-superior"><b className="hoja-hora">{c.salida ? salida(c.salida) : '—'}</b><span className="hoja-resolucion">{c.resolucion || c.codigo || `Posición ${c.posicion + 1}`}</span></span><strong className="hoja-turno-ruta">{c.ruta || c.nombre}</strong>{c.llegada && <span className="hoja-turno-llegada">Llega {hora(c.llegada)}</span>}</> : <strong>Parada propuesta</strong>}
        {c.estado === 'NO_OPERA' && <span className="hoja-turno-llegada">La frecuencia no opera este día</span>}
        {c.estado === 'CONFLICTO' && <strong className="rotacion-aviso-conflicto">Conflicto · revisar asignación</strong>}
        {c.motivos.map(m => <span className="hoja-turno-llegada" key={m}>{m}</span>)}
        {c.sustitucion && <span className="hoja-turno-llegada">Sustitución: {c.sustitucion.motivo}</span>}
        {publicada ? <span className="hoja-turno-llegada">{viajes.filter(v => v.fecha.slice(0, 10) === c.fecha && v.posicion === c.posicion).map(v => <span key={v.viaje_id}>Viaje: {v.viaje_id}</span>)}</span> : <span className="hoja-turno-enlace">Sustituir bus <span aria-hidden="true">↗</span></span>}
      </button>) : <span className="hoja-vacia">Sin turno en esta propuesta</span>}</div></td>)}</tr>)}</tbody></table></div>
    <footer className="hoja-cuadro-pie"><span>Las paradas propuestas no crean bloqueos de descanso.</span><span>Un conflicto impide publicar ese turno.</span></footer>
  </section>
}
