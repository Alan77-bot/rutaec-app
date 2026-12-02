import { Router } from "express";
import type { Request, Response, NextFunction } from "express";
import { prisma } from "../../lib/prisma.js";
import { autenticar } from "../../middlewares/autenticacion.js";
import {
  ErrorFlota,
  exigir,
  UUID_FLOTA,
  validarCategoria,
} from "./categorias.validacion.js";
const router = Router();
router.use(...autenticar);
router.use((req, res, next) => {
  try {
    const s = res.locals.sesion;
    exigir(
      s.rol === "cooperativa" && UUID_FLOTA.test(s.coopId || ""),
      "Gestión reservada al gerente de su cooperativa.",
      403,
    );
    if (!["GET", "HEAD"].includes(req.method)) {
      const permitidos = (process.env.FRONTEND_URL || "http://localhost:5173")
        .split(",")
        .map((x) => new URL(x.trim()).origin);
      exigir(
        permitidos.includes(req.get("origin") || ""),
        "Origen no permitido.",
        403,
      );
    }
    next();
  } catch (e) {
    next(e);
  }
});
router.get("/categorias", async (_req, res) => {
  res.json({
    datos:
      await prisma.$queryRaw`SELECT codigo,nombre,color,condiciones,activa,version FROM rutaec.categorias_asiento WHERE cooperativa_id=${res.locals.sesion.coopId}::uuid ORDER BY nombre,codigo`,
  });
});
router.post("/categorias", async (req, res) => {
  const s = res.locals.sesion;
  const datos = await prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM rutaec.cooperativas WHERE id=${s.coopId}::uuid FOR UPDATE`;
    const [fila] = await tx.$queryRaw<
      { siguiente: number }[]
    >`SELECT (COALESCE(MAX(CASE WHEN codigo ~ '^CAT_[0-9]{1,9}$' THEN substring(codigo from 5)::int ELSE 0 END),0)+1)::int AS siguiente FROM rutaec.categorias_asiento WHERE cooperativa_id=${s.coopId}::uuid`;
    const c = validarCategoria({
      ...req.body,
      codigo: "CAT_" + String(fila!.siguiente).padStart(4, "0"),
    });
    const [creada] = await tx.$queryRaw<
      any[]
    >`INSERT INTO rutaec.categorias_asiento(cooperativa_id,codigo,nombre,color,condiciones,activa) VALUES(${s.coopId}::uuid,${c.codigo},${c.nombre},${c.color},${c.condiciones},${c.activa}) RETURNING codigo,nombre,color,condiciones,activa,version`;
    return creada;
  });
  res.status(201).json({ datos });
});
router.put("/categorias/:codigo", async (req, res) => {
  const c = validarCategoria({ ...req.body, codigo: req.params.codigo }),
    coop = res.locals.sesion.coopId;
  exigir(
    Number.isInteger(req.body.version) && req.body.version > 0,
    "Versión requerida.",
  );
  const datos = await prisma.$transaction(async (tx) => {
    const [actual] = await tx.$queryRaw<
      any[]
    >`SELECT * FROM rutaec.categorias_asiento WHERE cooperativa_id=${coop}::uuid AND codigo=${c.codigo} FOR UPDATE`;
    exigir(actual, "Categoría no encontrada.", 404);
    exigir(
      actual.version === req.body.version,
      "La categoría cambió; recarga antes de guardar.",
      409,
    );
    if (!c.activa) {
      const usados = await tx.$queryRaw<
        any[]
      >`SELECT a.id FROM rutaec.asientos_bus a JOIN rutaec.buses b ON b.id=a.bus_id WHERE b.cooperativa_id=${coop}::uuid AND a.categoria=${c.codigo} LIMIT 1`;
      exigir(
        !usados.length,
        "Cambia primero la categoría de los asientos de la flota que todavía la utilizan.",
        409,
      );
    }
    const [fila] = await tx.$queryRaw<
      any[]
    >`UPDATE rutaec.categorias_asiento SET nombre=${c.nombre},color=${c.color},condiciones=${c.condiciones},activa=${c.activa},version=version+1 WHERE cooperativa_id=${coop}::uuid AND codigo=${c.codigo} RETURNING codigo,nombre,color,condiciones,activa,version`;
    return fila;
  });
  res.json({ datos });
});
router.use((e: any, _req: Request, res: Response, _next: NextFunction) => {
  if (e instanceof ErrorFlota) {
    res.status(e.estado).json({ error: e.message });
    return;
  }
  if (["23505", "P2002"].includes(e.code) || e.meta?.code === "23505") {
    res.status(409).json({
      error:
        "Ya existe esa placa, código o asignación. Revisa los datos antes de guardar.",
    });
    return;
  }
  console.error("[categorias]", { codigo: e.code ?? "ERROR" });
  res.status(500).json({
    error:
      "No se pudo completar la operación de flota. Comprueba que se aplicó el complemento SQL.",
  });
});
export default router;
