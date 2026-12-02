import { Router } from "express";
import type { Request, Response, NextFunction } from "express";
import { prisma } from "../../lib/prisma.js";
import {
  guardarFlotaCompleta,
  reservarNumeroUnidad,
} from "./flota.guardado.js";
import { autenticar } from "../../middlewares/autenticacion.js";
import {
  ErrorFlota,
  exigir,
  UUID_FLOTA,
  validarCategoria,
  validarPlano,
} from "./flota.validacion.js";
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
router.post("/guardar-bus", async (req, res) => {
  const datos = await guardarFlotaCompleta(req.body, res.locals.sesion);
  res.status(req.body.id ? 200 : 201).json({ datos });
});
router.post("/reservar-numero", async (req, res) => {
  res.json({
    datos: await reservarNumeroUnidad(req.body?.solicitudId, res.locals.sesion),
  });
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
  console.error("[guardado-bus]", { codigo: e.code ?? "ERROR" });
  res.status(500).json({
    error:
      "No se pudo completar la operación de flota. Comprueba que se aplicó el complemento SQL.",
  });
});
export default router;
