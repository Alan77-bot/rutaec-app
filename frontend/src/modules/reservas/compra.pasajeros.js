// Reglas de la compra de varios pasajeros (CC-12). No dependen de React para poder probarlas.

// Mismo límite que el servidor (gestion.service.ts).
export const MAXIMO_PASAJEROS = 10

/** Cantidad de pasajeros desde la URL o un campo: siempre un entero entre 1 y 10. */
export function leerCantidad(valor) {
  const numero = Math.trunc(Number(valor))
  if (!Number.isFinite(numero) || numero < 1) return 1
  return Math.min(numero, MAXIMO_PASAJEROS)
}

/** Al bajar la cantidad se conservan los primeros asientos elegidos. */
export function ajustarSeleccion(elegidos, cantidad) {
  return elegidos.length > cantidad ? elegidos.slice(0, cantidad) : elegidos
}

/**
 * Arma un pasajero por asiento elegido. Si ese asiento ya tenía datos (porque la
 * persona volvió un paso atrás), se conservan; solo los asientos nuevos empiezan vacíos.
 */
export function armarPasajeros(elegidos, previos, crearNuevo) {
  const porAsiento = new Map(previos.map(p => [p.asientoId, p]))
  return elegidos.map((asientoId, i) => {
    const nuevo = crearNuevo(asientoId, i)
    const previo = porAsiento.get(asientoId)
    // Los datos del asiento (número, categoría con su nombre y condiciones, precio) se toman
    // frescos del servidor; de lo anterior solo se conserva lo que escribió la persona.
    return previo
      ? {
          ...previo,
          asiento: nuevo.asiento,
          categoria: nuevo.categoria,
          categoria_nombre: nuevo.categoria_nombre,
          categoria_condiciones: nuevo.categoria_condiciones,
          precio: nuevo.precio,
        }
      : nuevo
  })
}

/**
 * Datos del paso de confirmación. Nombres y documento se toman del paso anterior (por si
 * se corrigieron); lo que solo se escribe en la confirmación se conserva para el mismo asiento.
 */
export function conservarDatosReserva(pasajeros, previos, crearNuevo) {
  const porAsiento = new Map((previos ?? []).map(d => [d.asientoId, d]))
  return pasajeros.map((p, i) => {
    const nuevo = crearNuevo(p, i)
    const previo = porAsiento.get(p.asientoId)
    if (!previo) return nuevo
    const mismoDocumento = previo.documento === nuevo.documento &&
      previo.tipoDocumento === nuevo.tipoDocumento && previo.paisDocumento === nuevo.paisDocumento
    // Cambiar de pasajero invalida los datos personales y descuentos del anterior.
    if (!mismoDocumento) return nuevo
    return {
      ...nuevo,
      fechaNacimiento: previo.fechaNacimiento,
      validacionId: previo.validacionId,
      politicaId: previo.politicaId,
      documentoVerificado: previo.documentoVerificado,
      paisDocumento: nuevo.paisDocumento,
    }
  })
}
