// Lectura del servicio público de frecuencias destacadas (PUB-04).
import { normalizarDestacadas } from './destacadas.reglas.js'

export const RUTA_DESTACADAS = '/api/publicidad/destacadas'

/**
 * Devuelve la lista ya limpia. Un 404 significa que el servicio todavía no está publicado:
 * la portada lo trata como "sin destacadas". Cualquier otro fallo lanza un error con mensaje.
 */
export async function obtenerDestacadas(signal) {
  const respuesta = await fetch(RUTA_DESTACADAS, { signal, headers: { Accept: 'application/json' } })
  if (respuesta.status === 404) return []
  const cuerpo = await respuesta.json().catch(() => null)
  if (!respuesta.ok) throw new Error(cuerpo?.error ?? 'No pudimos cargar las frecuencias patrocinadas.')
  return normalizarDestacadas(cuerpo?.data)
}
