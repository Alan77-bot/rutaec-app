export class ErrorFlota extends Error {
  constructor(
    public estado: number,
    mensaje: string,
  ) {
    super(mensaje);
  }
}
export function exigir(ok: unknown, mensaje: string, estado = 400): asserts ok {
  if (!ok) throw new ErrorFlota(estado, mensaje);
}
export const UUID_FLOTA =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export function validarCategoria(x: any) {
  exigir(
    x && typeof x === "object" && !Array.isArray(x),
    "Categoría inválida.",
  );
  exigir(
    typeof x.codigo === "string" && /^[A-Z][A-Z0-9_]{0,29}$/.test(x.codigo),
    "Código: letras mayúsculas, números o guion bajo (hasta 30).",
  );
  exigir(
    typeof x.nombre === "string" &&
      x.nombre.trim().length > 0 &&
      x.nombre.trim().length <= 60,
    "Nombre obligatorio, hasta 60 caracteres.",
  );
  exigir(
    typeof x.color === "string" && /^#[0-9a-fA-F]{6}$/.test(x.color),
    "Selecciona un color válido.",
  );
  exigir(typeof x.activa === "boolean", "Estado inválido.");
  exigir(
    x.condiciones === undefined ||
      (typeof x.condiciones === "string" &&
        x.condiciones.trim().length <= 2000),
    "Las condiciones deben tener hasta 2000 caracteres.",
  );
  return {
    codigo: x.codigo,
    nombre: x.nombre.trim(),
    color: x.color,
    activa: x.activa,
    condiciones: x.condiciones?.trim() ?? "",
  };
}
