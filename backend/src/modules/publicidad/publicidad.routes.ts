import { Router } from "express";
import type { Prisma } from '../../generated/prisma/client.js';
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
async function consultar(id: string, db:Prisma.TransactionClient=prisma) {
  const coop = await db.cooperativas.findUnique({
    where: { id },
    select: { id: true, nombre_comercial: true, activa: true },
  });
  exigir(coop, "Cooperativa no encontrada.", 404);
  const [datos] = await db.$queryRaw<
    any[]
  >`SELECT modalidad,cupo,habilitada,desde::text,hasta::text,version,actualizado_en,
   ((clock_timestamp() AT TIME ZONE 'America/Guayaquil')::date BETWEEN desde AND hasta AND habilitada) AS vigente
   FROM rutaec.publicidad_cupos WHERE cooperativa_id=${id}::uuid`;
  const [cuentas] = await db.$queryRaw<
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
async function seleccionGerente(coop:string) {
  return prisma.$transaction(async tx=>{
  const cupo=await consultar(coop,tx);
  const frecuencias=await tx.$queryRaw`SELECT f.id,f.codigo,r.nombre AS ruta,to_char(f.hora_salida,'HH24:MI') AS salida,f.activa,
    EXISTS(SELECT 1 FROM rutaec.publicidad_selecciones s WHERE s.cooperativa_id=f.cooperativa_id AND s.frecuencia_id=f.id) AS seleccionada,
    EXISTS(SELECT 1 FROM rutaec.v_publicidad_frecuencias v WHERE v.cooperativa_id=f.cooperativa_id AND v.frecuencia_id=f.id) AS publicitada
    FROM rutaec.frecuencias f JOIN rutaec.rutas r ON r.id=f.ruta_id AND r.cooperativa_id=f.cooperativa_id
    WHERE f.cooperativa_id=${coop}::uuid ORDER BY f.hora_salida,f.codigo`;
  return {...cupo,frecuencias};
  },{isolationLevel:'RepeatableRead'});
}
router.get('/selecciones',async(_req,res)=>{
  const s=res.locals.sesion;
  exigir(s.rol==='cooperativa'&&s.coopId,'Acceso reservado al gerente de la cooperativa.',403);
  res.setHeader('Cache-Control','private, no-store');res.json({datos:await seleccionGerente(s.coopId)});
});
router.put('/selecciones/:frecuenciaId',async(req,res)=>{
  const s=res.locals.sesion,id=String(req.params.frecuenciaId),b=req.body;
  exigir(s.rol==='cooperativa'&&s.coopId,'Acceso reservado al gerente de la cooperativa.',403);
  exigir(UUID.test(id)&&b&&typeof b==='object'&&typeof b.seleccionada==='boolean','Indica frecuencia y selección válidas.');
  exigir(Object.keys(b).every(k=>k==='seleccionada'),'El gerente solo puede modificar la selección; no el contrato.');
  await prisma.$transaction(async tx=>{
    // Mismo orden externo que administración; evita interbloqueo por FK al insertar.
    const [coop]=await tx.$queryRaw<{activa:boolean}[]>`SELECT activa FROM rutaec.cooperativas WHERE id=${s.coopId}::uuid FOR SHARE`;
    exigir(coop,'Cooperativa no encontrada.',404);
    const [permiso]=await tx.$queryRaw<{modalidad:string;cupo:number;version:number;vigente:boolean}[]>`SELECT modalidad,cupo,version,
      (habilitada AND (clock_timestamp() AT TIME ZONE 'America/Guayaquil')::date BETWEEN desde AND hasta) AS vigente
      FROM rutaec.publicidad_cupos WHERE cooperativa_id=${s.coopId}::uuid FOR UPDATE`;
    const [frecuencia]=await tx.$queryRaw<{activa:boolean}[]>`SELECT activa FROM rutaec.frecuencias WHERE id=${id}::uuid AND cooperativa_id=${s.coopId}::uuid FOR SHARE`;
    exigir(frecuencia,'La frecuencia no existe en tu cooperativa.',404);
    const [actual]=await tx.$queryRaw<{existe:boolean}[]>`SELECT EXISTS(SELECT 1 FROM rutaec.publicidad_selecciones WHERE cooperativa_id=${s.coopId}::uuid AND frecuencia_id=${id}::uuid) AS existe`;
    if(actual!.existe===b.seleccionada) return;
    if(b.seleccionada) {
      exigir(coop.activa&&permiso?.vigente,'No hay publicidad vigente para seleccionar frecuencias.',409);
      exigir(permiso.modalidad==='LIMITADA','La modalidad Todas incluye automáticamente las frecuencias activas.',409);
      exigir(frecuencia.activa,'Activa la frecuencia antes de seleccionarla.',409);
      const [usados]=await tx.$queryRaw<{n:number}[]>`SELECT count(*)::int AS n FROM rutaec.publicidad_selecciones WHERE cooperativa_id=${s.coopId}::uuid`;
      exigir(usados!.n<permiso.cupo,'Se agotaron los cupos. Retira otra frecuencia antes de añadir esta.',409);
      await tx.$executeRaw`INSERT INTO rutaec.publicidad_selecciones(cooperativa_id,frecuencia_id,seleccionado_por) VALUES(${s.coopId}::uuid,${id}::uuid,${s.id}::uuid)`;
    } else {
      // Regularizar selecciones sigue siendo posible con contrato vencido o TODAS.
      await tx.$executeRaw`DELETE FROM rutaec.publicidad_selecciones WHERE cooperativa_id=${s.coopId}::uuid AND frecuencia_id=${id}::uuid`;
    }
    await tx.$executeRaw`INSERT INTO rutaec.publicidad_selecciones_historial(cooperativa_id,frecuencia_id,actor_id,seleccionada,permiso_snapshot) VALUES(${s.coopId}::uuid,${id}::uuid,${s.id}::uuid,${b.seleccionada},${JSON.stringify(permiso??null)}::jsonb)`;
  });
  res.json({datos:await seleccionGerente(s.coopId)});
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
router.use((e:unknown,_req:import('express').Request,res:import('express').Response,next:import('express').NextFunction)=>{
  const error=e as {code?:string;meta?:{code?:string}};
  if(error.meta?.code==='23514'||error.code==='P2034'||error.meta?.code==='40P01') {
    res.status(409).json({error:'El permiso o la disponibilidad de cupos cambió. Actualiza y revisa la selección.'});return;
  }
  next(e);
});
router.use(errorAmpliacion);
export default router;
