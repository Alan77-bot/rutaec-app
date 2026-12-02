import { Router } from "express";
import type { Request, Response, NextFunction } from "express";
import { prisma } from "../../lib/prisma.js";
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
router.param("busId", (req, _res, next) => {
  try {
    exigir(UUID_FLOTA.test(String(req.params.busId)), "Bus inválido.");
    next();
  } catch (e) {
    next(e);
  }
});
router.get("/buses/:busId/plano", async (req, res) => {
  const coop = res.locals.sesion.coopId,
    id = String(req.params.busId);
  const bus = await prisma.buses.findFirst({
    where: { id, cooperativa_id: coop },
    include: {
      asientos_bus: {
        orderBy: [{ piso: "asc" }, { fila: "asc" }, { columna: "asc" }],
      },
    },
  });
  exigir(bus, "Bus no encontrado.", 404);
  const [plano] = await prisma.$queryRaw<
    any[]
  >`SELECT configuraciones,version FROM rutaec.planos_bus WHERE bus_id=${id}::uuid AND cooperativa_id=${coop}::uuid`;
  res.json({
    datos: {
      bus,
      asientos: bus.asientos_bus,
      configuraciones: plano?.configuraciones || null,
      version: plano?.version || 0,
    },
  });
});
router.put("/buses/:busId/plano", async (req, res) => {
  const s = res.locals.sesion,
    id = String(req.params.busId);
  exigir(
    Number.isInteger(req.body?.version) && req.body.version >= 0,
    "Versión del plano requerida.",
  );
  const datos = await prisma.$transaction(async (tx) => {
    const [bus] = await tx.$queryRaw<
      { id: string; pisos: number; capacidad: number }[]
    >`SELECT id,pisos,capacidad FROM rutaec.buses WHERE id=${id}::uuid AND cooperativa_id=${s.coopId}::uuid FOR UPDATE`;
    exigir(bus, "Bus no encontrado.", 404);
    const plano = validarPlano(
      req.body.asientos,
      req.body.configuraciones,
      bus.pisos,
      bus.capacidad,
    );
    const [actual] = await tx.$queryRaw<
      any[]
    >`SELECT version FROM rutaec.planos_bus WHERE bus_id=${id}::uuid`;
    exigir(
      (actual?.version || 0) === req.body.version,
      "Otro usuario cambió el plano. Recarga para no sobrescribirlo.",
      409,
    );
    // El catálogo se bloquea antes de los cambios para serializar desactivación/guardado.
    const categorias = await tx.$queryRaw<
      { codigo: string; activa: boolean }[]
    >`SELECT codigo,activa FROM rutaec.categorias_asiento WHERE cooperativa_id=${s.coopId}::uuid ORDER BY codigo FOR UPDATE`;
    exigir(
      plano.asientos.every((a) =>
        categorias.some((c) => c.codigo === a.categoria && c.activa),
      ),
      "Hay categorías inactivas o ajenas a la cooperativa.",
    );
    await tx.$queryRaw`SELECT set_config('app.usuario_id',${s.id},true)`;
    // asientos_viaje es una copia: nunca editar sus filas ni los boletos históricos.
    await tx.asientos_bus.deleteMany({ where: { bus_id: id } });
    await tx.asientos_bus.createMany({
      data: plano.asientos.map((a) => ({ ...a, bus_id: id })),
    });
    const [guardado] = await tx.$queryRaw<
      any[]
    >`INSERT INTO rutaec.planos_bus(bus_id,cooperativa_id,configuraciones,actualizado_por) VALUES(${id}::uuid,${s.coopId}::uuid,${JSON.stringify(plano.configuraciones)}::jsonb,${s.id}::uuid) ON CONFLICT(bus_id) DO UPDATE SET configuraciones=excluded.configuraciones,actualizado_por=excluded.actualizado_por,actualizado_en=clock_timestamp(),version=rutaec.planos_bus.version+1 RETURNING version`;
    return {
      asientos: await tx.asientos_bus.findMany({
        where: { bus_id: id },
        orderBy: [{ piso: "asc" }, { fila: "asc" }, { columna: "asc" }],
      }),
      configuraciones: plano.configuraciones,
      version: guardado.version,
    };
  });
  res.json({
    datos,
    mensaje: "Plano guardado. Los viajes ya creados conservan su distribución.",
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
  console.error("[plano]", { codigo: e.code ?? "ERROR" });
  res.status(500).json({
    error:
      "No se pudo completar la operación de flota. Comprueba que se aplicó el complemento SQL.",
  });
});
export default router;
