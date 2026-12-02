// Reglas de las frecuencias destacadas de la portada (PUB-02). No dependen de React para poder probarlas.
// Contrato del servicio de PUB-04 (Integrante 4): docs/api/publicidad.md, GET /api/publicidad/frecuencias-destacadas.

import { addDays, parse } from '../../data/fechas.js'

const NOMBRE_DIA = ['', 'Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb', 'Dom']
const HORA = /^([01]\d|2[0-3]):[0-5]\d$/

const texto = (v) => (typeof v === 'string' ? v.trim() : '')

/** Día ISO de una fecha 'AAAA-MM-DD': 1 = lunes … 7 = domingo. */
export function diaIso(fecha) {
  return parse(fecha).getDay() || 7
}

/**
 * Limpia la respuesta del servicio ({ datos: [...], generadoEn }): descarta elementos incompletos,
 * deja una tarjeta por frecuencia y conserva el orden que entrega el servidor (cooperativa y hora;
 * no se reordena por popularidad ni por pago).
 */
export function normalizarDestacadas(cuerpo) {
  const lista = Array.isArray(cuerpo?.datos) ? cuerpo.datos : []
  const vistas = new Set()
  const salida = []
  for (const d of lista) {
    const frecuenciaId = texto(d?.frecuenciaId)
    const origen = texto(d?.origen)
    const destino = texto(d?.destino)
    const nombre = texto(d?.cooperativa?.nombre)
    if (!frecuenciaId || !origen || !destino || !nombre || origen === destino || vistas.has(frecuenciaId)) continue
    vistas.add(frecuenciaId)
    const dias = [...new Set(Array.isArray(d.diasOperacion) ? d.diasOperacion : [])]
      .filter(x => Number.isInteger(x) && x >= 1 && x <= 7)
      .sort((a, b) => a - b)
    salida.push({
      frecuenciaId,
      codigo: texto(d.codigo),
      horaSalida: HORA.test(texto(d.horaSalida)) ? texto(d.horaSalida) : '',
      dias,
      origen,
      destino,
      etiqueta: texto(d.etiqueta) || 'Publicidad',
      cooperativa: {
        id: texto(d.cooperativa.id),
        nombre,
        logo: texto(d.cooperativa.logo) || null,
      },
    })
  }
  return salida
}

const COLOR_BASE = '#1b3f68'

/**
 * El servicio de PUB-04 no envía el color de la cooperativa; se toma de las cooperativas que ya
 * carga la portada. Si no está o no es válido, se usa el color base.
 */
export function colorCooperativa(id, cooperativas) {
  const color = (cooperativas ?? []).find(c => c?.id === id)?.color
  return typeof color === 'string' && /^#[0-9a-f]{6}$/i.test(color) ? color : COLOR_BASE
}

/** "Todos los días", "Lun a Vie", "Sáb y Dom" o la lista de días. */
export function resumenDias(dias) {
  if (!dias.length || dias.length === 7) return 'Todos los días'
  if (dias.join() === '1,2,3,4,5') return 'Lun a Vie'
  if (dias.join() === '6,7') return 'Sáb y Dom'
  return dias.map(d => NOMBRE_DIA[d]).join(', ')
}

/**
 * Fecha para buscar esa frecuencia: la elegida en la portada si ese día opera; si no, el siguiente
 * día en que opera. Nunca una fecha pasada. `cambiada` indica que no es la fecha elegida.
 */
export function fechaParaBuscar(elegida, dias, hoy) {
  const desde = !elegida || elegida < hoy ? hoy : elegida
  if (!dias.length) return { fecha: desde, cambiada: desde !== elegida }
  for (let i = 0; i < 7; i++) {
    const fecha = addDays(desde, i)
    if (dias.includes(diaIso(fecha))) return { fecha, cambiada: fecha !== elegida }
  }
  return { fecha: desde, cambiada: desde !== elegida }
}

/** Enlace a la búsqueda del mismo recorrido. No reserva ni garantiza asiento. */
export function enlaceBusqueda(destacada, fecha, pasajeros) {
  const n = Math.max(1, Math.trunc(Number(pasajeros)) || 1)
  return '/buscar?' + new URLSearchParams({ origen: destacada.origen, destino: destacada.destino, fecha, n: String(n) })
}
