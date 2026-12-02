// Detección básica; no pretende reconocer todos los datos personales en lenguaje libre.
export function contieneContacto(texto: string): boolean {
 return /[\w.+-]+@[\w.-]+\.[a-z]{2,}/i.test(texto)
   || /(?:\d[ .()+-]*){7,}/.test(texto)
   || /(?:c[ée]dula|pasaporte|documento|ruc)\s*[:#-]?\s*[a-z0-9-]{5,}/i.test(texto);
}
export function comentarioPublico(texto: string): string {
 return contieneContacto(texto) ? '[Comentario retirado por contener datos de contacto o identificación]' : texto;
}
