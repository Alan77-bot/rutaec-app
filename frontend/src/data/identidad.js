// Datos que el navegador guarda para una cuenta y no deben pasar a la siguiente (CC-11).
//
// Al salir, al vencer la sesión o al entrar con otra cuenta se borran: así el cliente
// que usa la misma computadora después de un oficinista no hereda el comprador de
// ventanilla (cédula y nombres) ni la cooperativa que el otro tenía elegida.

export const CLAVES_PRIVADAS = [
  'rutaec:comprador-presencial', // comprador que el oficinista registró en ventanilla
  'rutaec:comprador-ventanilla',
  'rutaec:cooperativa-publica', // selección heredada de la cooperativa
]

// Aviso para que cada contexto reinicie su propio estado en memoria.
export const EVENTO_IDENTIDAD = 'rutaec:identidad-cambiada'

export function limpiarDatosPrivados(almacen = globalThis.sessionStorage) {
  for (const clave of CLAVES_PRIVADAS) {
    try {
      almacen?.removeItem(clave)
    } catch { /* El cambio de cuenta sigue aunque el almacenamiento no esté disponible. */ }
  }
}

export function avisarCambioDeIdentidad(destino = globalThis.window) {
  limpiarDatosPrivados()
  destino?.dispatchEvent?.(new Event(EVENTO_IDENTIDAD))
}
