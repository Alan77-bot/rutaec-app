// Agrupa para visualizar, conservando fecha y posición originales para editar.
export function propuestaPorUnidad(propuesta, seleccionados, buses) {
  const ids = [...new Set([...seleccionados, ...propuesta.celdas.map(c => c.bus_id)])]
  return ids.map(id => {
    const bus = buses.find(b => b.id === id)
    const celda = propuesta.celdas.find(c => c.bus_id === id)
    return { id, unidad: celda?.unidad || bus?.numero_unidad, placa: celda?.placa || bus?.placa,
      celdas: Object.fromEntries(propuesta.fechas.map(fecha => [fecha, propuesta.celdas.filter(c => c.bus_id === id && c.fecha === fecha).sort((a, b) => a.posicion - b.posicion)])),
    }
  })
}
