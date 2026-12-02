import type { Request, Response, NextFunction } from "express";
export const UUID =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export class ErrorAmpliacion extends Error {
  constructor(
    public estado: number,
    mensaje: string,
  ) {
    super(mensaje);
  }
}
export function exigir(x: unknown, mensaje: string, estado = 400): asserts x {
  if (!x) throw new ErrorAmpliacion(estado, mensaje);
}
export function origenEscritura(
  req: Request,
  _res: Response,
  next: NextFunction,
) {
  if (!["GET", "HEAD", "OPTIONS"].includes(req.method)) {
    const permitidos = (process.env.FRONTEND_URL || "http://localhost:5173")
      .split(",")
      .map((x) => new URL(x.trim()).origin);
    if (!permitidos.includes(req.get("origin") || "")) {
      next(new ErrorAmpliacion(403, "Origen no permitido."));
      return;
    }
  }
  next();
}
export function errorAmpliacion(
  e: any,
  _req: Request,
  res: Response,
  _next: NextFunction,
) {
  if (e instanceof ErrorAmpliacion) {
    res.status(e.estado).json({ error: e.message });
    return;
  }
  if (e.code === "P2002" || e.meta?.code === "23505") {
    res
      .status(409)
      .json({ error: "El registro ya existe. Recarga antes de guardar." });
    return;
  }
  console.error("[valoraciones]", {codigo: e.code ?? "ERROR"});
  res
    .status(500)
    .json({
      error:
        "No se pudo completar la operación. Comprueba la conexión y la actualización de la base de datos.",
    });
}
export function fechaIso(x: unknown) {
  exigir(
    typeof x === "string" && /^\d{4}-\d{2}-\d{2}$/.test(x),
    "Indica una fecha válida.",
  );
  exigir(
    Number.isFinite(Date.parse(x)) &&
      new Date(x).toISOString().slice(0, 10) === x,
    "Indica una fecha válida.",
  );
  return x;
}
