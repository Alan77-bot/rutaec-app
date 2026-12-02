import { Router } from "express";
import { prisma } from "../../lib/prisma.js";
import { autenticar } from "../../middlewares/autenticacion.js";
import {
  errorAmpliacion,
  exigir,
  fechaIso,
  origenEscritura,
  UUID,
} from "../ampliacion/http.js";
const router = Router();
router.use(...autenticar, origenEscritura);
router.use((req, res, next) => {
  try {
    const s = res.locals.sesion;
    exigir(
      ["admin", "cooperativa"].includes(s.rol),
      "Acceso reservado a administración y al gerente.",
      403,
    );
    next();
  } catch (e) {
    next(e);
  }
});
router.param("cooperativaId", (req, res, next) => {
  try {
    const id = String(req.params.cooperativaId),
      s = res.locals.sesion;
    exigir(UUID.test(id), "Cooperativa inválida.");
    exigir(
      s.rol === "admin" || s.coopId === id,
      "Cooperativa no disponible.",
      404,
    );
    next();
  } catch (e) {
    next(e);
  }
});
async function consultar(id: string) {
  const coop = await prisma.cooperativas.findUnique({
    where: { id },
    select: { id: true, nombre_comercial: true, activa: true },
  });
  exigir(coop, "Cooperativa no encontrada.", 404);
  const [datos] = await prisma.$queryRaw<
    any[]
  >`SELECT modalidad,cupo,habilitada,desde::text,hasta::text,version,actualizado_en,
   ((clock_timestamp() AT TIME ZONE 'America/Guayaquil')::date BETWEEN desde AND hasta AND habilitada) AS vigente
   FROM rutaec.publicidad_cupos WHERE cooperativa_id=${id}::uuid`;
  const [cuentas] = await prisma.$queryRaw<
    { seleccionadas: number; publicitadas: number }[]
  >`SELECT
   (SELECT count(*)::int FROM rutaec.publicidad_selecciones WHERE cooperativa_id=${id}::uuid) AS seleccionadas,
   (SELECT count(*)::int FROM rutaec.v_publicidad_frecuencias WHERE cooperativa_id=${id}::uuid) AS publicitadas`;
  if (datos) datos.vigente = datos.vigente && coop.activa;
  return { cooperativa: coop, permiso: datos || null, ...cuentas };
}
router.get("/cooperativas/:cooperativaId/cupo", async (req, res) => {
  res.json({ datos: await consultar(String(req.params.cooperativaId)) });
});
router.get("/cooperativas/:cooperativaId/historial", async (req, res) => {
  exigir(
    res.locals.sesion.rol === "admin",
    "Solo administración consulta este historial.",
    403,
  );
  await consultar(String(req.params.cooperativaId));
  res.json({
    datos:
      await prisma.$queryRaw`SELECT id,anterior,nuevo,actor_id,creado_en FROM rutaec.publicidad_cupos_historial WHERE cooperativa_id=${String(req.params.cooperativaId)}::uuid ORDER BY creado_en DESC,id DESC LIMIT 20`,
  });
});
router.put("/cooperativas/:cooperativaId/cupo", async (req, res) => {
  const s = res.locals.sesion,
    id = String(req.params.cooperativaId),
    b = req.body;
  exigir(
    s.rol === "admin",
    "Solo el administrador puede habilitar publicidad.",
    403,
  );
  exigir(b && typeof b === "object" && !Array.isArray(b), "Datos inválidos.");
  exigir(["LIMITADA", "TODAS"].includes(b.modalidad), "Modalidad inválida.");
  exigir(
    Number.isInteger(b.cupo) && b.cupo >= 0 && b.cupo <= 10000,
    "Cupo: entero entre 0 y 10000.",
  );
  exigir(typeof b.habilitada === "boolean", "Estado de publicidad inválido.");
  exigir(Number.isInteger(b.version) && b.version >= 0, "Versión requerida.");
  const desde = fechaIso(b.desde),
    hasta = fechaIso(b.hasta);
  exigir(
    hasta >= desde,
    "La fecha final debe ser igual o posterior a la inicial.",
  );
  await prisma.$transaction(async (tx) => {
    const coops = await tx.$queryRaw<
      any[]
    >`SELECT id FROM rutaec.cooperativas WHERE id=${id}::uuid FOR UPDATE`;
    exigir(coops.length, "Cooperativa no encontrada.", 404);
    const [actual] = await tx.$queryRaw<
      any[]
    >`SELECT version FROM rutaec.publicidad_cupos WHERE cooperativa_id=${id}::uuid FOR UPDATE`;
    exigir(
      (actual?.version || 0) === b.version,
      "Los cupos cambiaron en otra ventana. Recarga antes de guardar.",
      409,
    );
    const [usados] = await tx.$queryRaw<
      { n: number }[]
    >`SELECT count(*)::int AS n FROM rutaec.publicidad_selecciones WHERE cooperativa_id=${id}::uuid`;
    exigir(
      b.modalidad === "TODAS" || b.cupo >= usados!.n,
      `Hay ${usados!.n} frecuencias seleccionadas. El gerente debe retirar las sobrantes antes de reducir el cupo.`,
      409,
    );
    await tx.$executeRaw`INSERT INTO rutaec.publicidad_cupos(cooperativa_id,modalidad,cupo,habilitada,desde,hasta,actualizado_por)
      VALUES(${id}::uuid,${b.modalidad},${b.modalidad === "TODAS" ? 0 : b.cupo},${b.habilitada},${desde}::date,${hasta}::date,${s.id}::uuid)
      ON CONFLICT(cooperativa_id) DO UPDATE SET modalidad=excluded.modalidad,cupo=excluded.cupo,habilitada=excluded.habilitada,desde=excluded.desde,hasta=excluded.hasta,actualizado_por=excluded.actualizado_por,actualizado_en=clock_timestamp(),version=rutaec.publicidad_cupos.version+1`;
  });
  res.json({ datos: await consultar(id) });
});
router.use(errorAmpliacion);
export default router;
