// Regla única para validar correos en todo el backend (CC-09).
//
// No mira el proveedor: Gmail, Outlook/Hotmail, Yahoo o un dominio institucional
// como uta.edu.ec pasan exactamente las mismas comprobaciones. Solo rechaza
// direcciones mal escritas (puntos seguidos, dominio sin extensión, espacios...).
// Que el correo exista de verdad solo lo confirma la entrega del código.

const MAXIMO = 254;
const MAXIMO_LOCAL = 64;
// Parte local: caracteres permitidos por RFC 5322 en una dirección sin comillas.
const LOCAL = /^[A-Za-z0-9!#$%&'*+/=?^_`{|}~-]+(\.[A-Za-z0-9!#$%&'*+/=?^_`{|}~-]+)*$/;
// Cada parte del dominio: letras, números y guiones, sin empezar ni terminar en guion.
const ETIQUETA = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/i;
// La extensión final (com, ec, edu...) tiene al menos dos letras.
const EXTENSION = /^[a-z]{2,63}$/i;

/** Devuelve el correo normalizado (sin espacios y en minúsculas) o null si no es válido. */
export function normalizarCorreo(valor: unknown): string | null {
  if (typeof valor !== "string") return null;

  const correo = valor.trim().toLowerCase();
  if (!correo || correo.length > MAXIMO) return null;

  const arroba = correo.lastIndexOf("@");
  if (arroba <= 0 || correo.indexOf("@") !== arroba) return null;

  const local = correo.slice(0, arroba);
  const dominio = correo.slice(arroba + 1);
  if (local.length > MAXIMO_LOCAL || !LOCAL.test(local)) return null;

  const etiquetas = dominio.split(".");
  if (etiquetas.length < 2 || !etiquetas.every((e) => ETIQUETA.test(e))) return null;
  if (!EXTENSION.test(etiquetas[etiquetas.length - 1])) return null;

  return correo;
}

export function esCorreoValido(valor: unknown): boolean {
  return normalizarCorreo(valor) !== null;
}

/** Oculta la mayor parte del correo para los registros del servidor. */
export function enmascararCorreo(correo: string): string {
  const [local = "", dominio = ""] = correo.split("@");
  return `${local.slice(0, 2)}***@${dominio}`;
}
