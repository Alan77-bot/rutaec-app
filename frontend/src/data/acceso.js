import { RUTA_POR_ROL } from './usuarios.js'

export const esPersonal = rol => ['admin', 'cooperativa', 'oficinista', 'chofer'].includes(rol)
export const inicioPorRol = rol => RUTA_POR_ROL[rol] || '/'

export function cooperativaVisible(sesion, seleccion) {
  if (sesion?.rol === 'admin') return null
  if (['cooperativa', 'oficinista', 'chofer'].includes(sesion?.rol)) return sesion.coopId || null
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(seleccion || '') ? seleccion : null
}

// Páginas a las que el login puede devolver a un cliente (CC-11). Una ruta guardada de
// otra cuenta (por ejemplo /oficinista al cerrar sesión) no se hereda: se va al inicio.
const RUTAS_DEL_CLIENTE = ['/buscar', '/comprar/', '/pagar/', '/reserva/', '/mis-reservas', '/mis-viajes', '/boleto/', '/descuentos', '/incidencias', '/perfil']

export function destinoTrasIngresar(rol, solicitado) {
  const inicio = inicioPorRol(rol)
  if (rol !== 'usuario' || typeof solicitado !== 'string') return inicio
  if (!solicitado.startsWith('/') || solicitado.startsWith('//') || solicitado.includes('\\')) return inicio
  const ruta = solicitado.split(/[?#]/)[0]
  return RUTAS_DEL_CLIENTE.some(p => p.endsWith('/') ? ruta.startsWith(p) : ruta === p || ruta.startsWith(p + '/')) ? solicitado : inicio
}
