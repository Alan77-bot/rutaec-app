// Misma regla que backend/src/modules/usuarios/correo.validacion.ts (CC-09).
// No depende del proveedor: Gmail, Outlook/Hotmail o dominios .edu.ec pasan igual.
// El servidor vuelve a validar; esta copia solo evita enviar algo mal escrito.

const LOCAL = /^[A-Za-z0-9!#$%&'*+/=?^_`{|}~-]+(\.[A-Za-z0-9!#$%&'*+/=?^_`{|}~-]+)*$/
const ETIQUETA = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/i
const EXTENSION = /^[a-z]{2,63}$/i

export function normalizarCorreo(valor) {
  if (typeof valor !== 'string') return null
  const correo = valor.trim().toLowerCase()
  if (!correo || correo.length > 254) return null

  const arroba = correo.lastIndexOf('@')
  if (arroba <= 0 || correo.indexOf('@') !== arroba) return null

  const local = correo.slice(0, arroba)
  const etiquetas = correo.slice(arroba + 1).split('.')
  if (local.length > 64 || !LOCAL.test(local)) return null
  if (etiquetas.length < 2 || !etiquetas.every(e => ETIQUETA.test(e))) return null
  if (!EXTENSION.test(etiquetas.at(-1))) return null

  return correo
}

export const esCorreoValido = valor => normalizarCorreo(valor) !== null
