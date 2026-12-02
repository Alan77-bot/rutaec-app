// Vista por unidad sobre las mismas asignaciones: no genera ni modifica viajes.
export function matrizPorUnidad(datos) {
  const unidades = new Map()
  const agregar = bus => {
    if (!bus?.id || unidades.has(bus.id)) return
    unidades.set(bus.id, { ...bus, celdas: Object.fromEntries(datos.fechas.map(d => [d, []])) })
  }
  for (const bus of datos.buses || []) agregar(bus)
  for (const fila of datos.filas || []) {
    for (const fecha of datos.fechas) {
      for (const celda of fila.celdas[fecha] || []) {
        agregar({ id: celda.bus_id, numero_unidad: celda.unidad, placa: celda.placa, historico: true })
        const unidad = unidades.get(celda.bus_id)
        if (!unidad) continue
        const tipo = fila.tipo === 'FRECUENCIA' ? 'VIAJE' : fila.tipo
        const id = `${tipo}:${celda.viaje_id || celda.agenda_id || fila.id}:${celda.bus_id}`
        if (unidad.celdas[fecha].some(c => c.id === id)) continue
        unidad.celdas[fecha].push({ ...celda, id, fecha, tipo, frecuencia_id: fila.tipo === 'FRECUENCIA' ? fila.id : null, codigo: fila.codigo, ruta: fila.ruta, resolucion: fila.resolucion })
      }
    }
  }
  const comparar = new Intl.Collator('es', { numeric: true, sensitivity: 'base' }).compare
  return [...unidades.values()].sort((a, b) => comparar(a.numero_unidad, b.numero_unidad)).map(bus => ({ ...bus,
    celdas: Object.fromEntries(datos.fechas.map(fecha => {
      const celdas = bus.celdas[fecha].sort((a, b) => (a.salida || '').localeCompare(b.salida || '') || a.id.localeCompare(b.id))
      return [fecha, celdas.length ? celdas : [{ id: `vacia:${bus.id}:${fecha}`, bus_id: bus.id, unidad: bus.numero_unidad, placa: bus.placa, fecha, tipo: 'SIN_ASIGNACION', detalle: 'No hay turnos ni bloqueos registrados para esta fecha.' }]]
    })),
  }))
}
export function desplazarFecha(fecha, dias) {
  return new Date(Date.parse(`${fecha}T12:00:00Z`) + dias * 86400000).toISOString().slice(0, 10)
}
