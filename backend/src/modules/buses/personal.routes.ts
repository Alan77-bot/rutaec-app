import { Router } from "express";
import type { Request, Response, NextFunction } from "express";
import { prisma } from "../../lib/prisma.js";
import { autenticar } from "../../middlewares/autenticacion.js";
import { exigir, origenEscritura, UUID as UUID_FLOTA, ErrorAmpliacion as ErrorFlota } from "../ampliacion/http.js";
const router = Router();
router.use(...autenticar, origenEscritura);
router.use((_req, res, next) => {
 try {
  const s=res.locals.sesion;
  exigir(s.rol==='cooperativa' && UUID_FLOTA.test(s.coopId||''), 'Gestión reservada al gerente de su cooperativa.',403);
  next();
 } catch(e) {next(e);}
});
router.param('busId',(req,_res,next)=>{
 try {exigir(UUID_FLOTA.test(String(req.params.busId)), 'Bus inválido.');next();} catch(e){next(e);}
});
router.get("/personal-disponible", async (_req, res) => {
  const coop = res.locals.sesion.coopId;
  res.json({
    datos:
      await prisma.$queryRaw`SELECT u.id,u.nombres,u.apellidos,m.rol,a.bus_id,b.numero_unidad FROM rutaec.miembros_cooperativa m JOIN rutaec.usuarios u ON u.id=m.usuario_id LEFT JOIN rutaec.personal_bus_asignaciones a ON a.usuario_id=u.id AND a.retirado_en IS NULL LEFT JOIN rutaec.buses b ON b.id=a.bus_id WHERE m.cooperativa_id=${coop}::uuid AND m.activo AND u.activo AND u.correo_verificado_en IS NOT NULL AND m.rol IN ('CHOFER','AYUDANTE') ORDER BY u.apellidos,u.nombres`,
  });
});
router.get("/buses/:busId/personal", async (req, res) => {
  const id = String(req.params.busId),
    coop = res.locals.sesion.coopId;
  exigir(
    await prisma.buses.findFirst({
      where: { id, cooperativa_id: coop },
      select: { id: true },
    }),
    "Bus no encontrado.",
    404,
  );
  res.json({
    datos:
      await prisma.$queryRaw`SELECT a.id,a.usuario_id,a.puesto,a.asignado_en,a.retirado_en,u.nombres,u.apellidos,(u.activo AND m.activo AND m.rol=a.puesto AND u.correo_verificado_en IS NOT NULL) AS habilitado FROM rutaec.personal_bus_asignaciones a JOIN rutaec.usuarios u ON u.id=a.usuario_id JOIN rutaec.miembros_cooperativa m ON m.cooperativa_id=a.cooperativa_id AND m.usuario_id=a.usuario_id WHERE a.bus_id=${id}::uuid AND a.cooperativa_id=${coop}::uuid ORDER BY a.asignado_en DESC`,
  });
});
router.post("/buses/:busId/personal", async (req, res) => {
  const s = res.locals.sesion,
    id = String(req.params.busId),
    usuario = req.body?.usuarioId;
  exigir(
    typeof usuario === "string" && UUID_FLOTA.test(usuario),
    "Selecciona personal válido.",
  );
  const datos = await prisma.$transaction(async (tx) => {
    const bus = await tx.$queryRaw<
      any[]
    >`SELECT id,estado FROM rutaec.buses WHERE id=${id}::uuid AND cooperativa_id=${s.coopId}::uuid FOR UPDATE`;
    exigir(bus.length, "Bus no encontrado.", 404);
    exigir(
      bus[0].estado === "ACTIVO",
      "Solo se puede asignar personal a buses activos.",
      409,
    );
    const [miembro] = await tx.$queryRaw<
      any[]
    >`SELECT m.rol,m.activo,u.activo AS usuario_activo,u.correo_verificado_en FROM rutaec.miembros_cooperativa m JOIN rutaec.usuarios u ON u.id=m.usuario_id WHERE m.cooperativa_id=${s.coopId}::uuid AND m.usuario_id=${usuario}::uuid FOR UPDATE OF m,u`;
    exigir(
      miembro &&
        miembro.activo &&
        miembro.usuario_activo &&
        miembro.correo_verificado_en &&
        ["CHOFER", "AYUDANTE"].includes(miembro.rol),
      "Personal activo y verificado de esta cooperativa requerido.",
    );
    const [previa] = await tx.$queryRaw<
      any[]
    >`SELECT id,bus_id FROM rutaec.personal_bus_asignaciones WHERE usuario_id=${usuario}::uuid AND retirado_en IS NULL`;
    if (previa) {
      exigir(
        previa.bus_id === id,
        "El personal ya pertenece a otra unidad. Retira primero su asignación.",
        409,
      );
      return previa;
    }
    const [fila] = await tx.$queryRaw<
      any[]
    >`INSERT INTO rutaec.personal_bus_asignaciones(cooperativa_id,bus_id,usuario_id,puesto,asignado_por) VALUES(${s.coopId}::uuid,${id}::uuid,${usuario}::uuid,${miembro.rol},${s.id}::uuid) RETURNING id,bus_id,usuario_id,puesto,asignado_en`;
    return fila;
  });
  res.status(201).json({ datos });
});
router.post(
  "/buses/:busId/personal/:asignacionId/retirar",
  async (req, res) => {
    const s = res.locals.sesion,
      id = String(req.params.busId),
      asignacion = String(req.params.asignacionId);
    exigir(UUID_FLOTA.test(asignacion), "Asignación inválida.");
    const datos = await prisma.$transaction(async (tx) => {
      const buses=await tx.$queryRaw<any[]>`SELECT id FROM rutaec.buses WHERE id=${id}::uuid AND cooperativa_id=${s.coopId}::uuid FOR UPDATE`;
      exigir(buses.length,'Bus no encontrado.',404);
      return tx.$queryRaw<any[]>`UPDATE rutaec.personal_bus_asignaciones SET retirado_en=clock_timestamp(),retirado_por=${s.id}::uuid WHERE id=${asignacion}::uuid AND bus_id=${id}::uuid AND cooperativa_id=${s.coopId}::uuid AND retirado_en IS NULL RETURNING id`;
    });
    exigir(
      datos.length,
      "Asignación activa no encontrada. Recarga el historial.",
      409,
    );
    res.json({ datos: datos[0] });
  },
);
router.use((e: any, _req: Request, res: Response, _next: NextFunction) => {
  if (e instanceof ErrorFlota) {
    res.status(e.estado).json({ error: e.message });
    return;
  }
  if (["23505", "P2002"].includes(e.code) || e.meta?.code === "23505") {
    res.status(409).json({
      error:
        "El personal ya tiene una asignación activa. Actualiza los datos antes de guardar.",
    });
    return;
  }
  console.error("[personal-bus]", e);
  res.status(500).json({
    error:
      "No se pudo completar la operación de flota. Comprueba que se aplicó el complemento SQL.",
  });
});
export default router;
