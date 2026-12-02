import { contieneContacto, comentarioPublico } from "./comentario.js";
import { Router } from "express";
import { prisma } from "../../lib/prisma.js";
import { autenticar } from "../../middlewares/autenticacion.js";
import {
  errorAmpliacion,
  exigir,
  origenEscritura,
  UUID,
} from "./valoraciones.http.js";
const router = Router();
router.get("/cooperativas/:id", async (req, res) => {
  const id = String(req.params.id);
  exigir(UUID.test(id), "Cooperativa inválida.");
  exigir(
    await prisma.cooperativas.findFirst({
      where: { id, activa: true },
      select: { id: true },
    }),
    "Cooperativa no disponible.",
    404,
  );
  const [resumen] = await prisma.$queryRaw<
    any[]
  >`SELECT count(*)::int AS total,round(avg(puntuacion),1)::float8 AS promedio FROM rutaec.v_valoraciones_publicas WHERE cooperativa_id=${id}::uuid`;
  const comentarios =
    await prisma.$queryRaw<any[]>`SELECT id,puntuacion,comentario,creada_en FROM rutaec.v_valoraciones_publicas WHERE cooperativa_id=${id}::uuid ORDER BY creada_en DESC,id DESC LIMIT 12`;
  res.json({ datos: { ...resumen, comentarios: comentarios.map(x => ({...x, comentario: comentarioPublico(x.comentario)})) } });
});
router.use(...autenticar, origenEscritura);
async function contexto(
  boleto: string,
  usuario: string,
  tx: any = prisma,
  bloquear = false,
) {
  // Los bloqueos se toman dentro de la escritura, coordinando anulaciones y valoración.
  const consulta = await tx.$queryRawUnsafe(
    `SELECT b.id,b.estado AS boleto_estado,c.estado AS compra_estado,d.estado AS detalle_estado,
    c.comprador_id,c.cooperativa_id,c.viaje_id,v.estado AS viaje_estado,a.fin,(a.fin<=clock_timestamp()) AS realizado
    FROM rutaec.boletos b JOIN rutaec.compras c ON c.id=b.compra_id JOIN rutaec.detalle_compra d ON d.id=b.detalle_id
    JOIN rutaec.viajes v ON v.id=c.viaje_id JOIN rutaec.agenda_bus a ON a.id=v.agenda_id WHERE b.id=$1::uuid AND c.comprador_id=$2::uuid
    ${bloquear ? "FOR SHARE OF b,c,d,v,a" : ""}`,
    boleto,
    usuario,
  );
  const x = consulta[0];
  exigir(x, "Boleto no encontrado.", 404);
  const puede =
    x.boleto_estado === "EMITIDO" &&
    x.compra_estado === "CONFIRMADA" &&
    x.detalle_estado === "CONFIRMADO" &&
    x.viaje_estado !== "CANCELADO" &&
    x.realizado;
  return {
    ...x,
    puede,
    motivo: puede
      ? ""
      : !x.realizado
        ? "Podrás valorar después de la llegada final del viaje."
        : "El boleto o la compra ya no están habilitados para valorar.",
  };
}
router.get("/boletos/:id", async (req, res) => {
  const id = String(req.params.id),
    s = res.locals.sesion;
  exigir(UUID.test(id), "Boleto inválido.");
  exigir(s.rol === "usuario", "Solo el comprador puede valorar.", 403);
  const x = await contexto(id, s.id);
  const [valoracion] = await prisma.$queryRaw<
    any[]
  >`SELECT id,puntuacion,comentario,version,oculta,motivo_moderacion,creada_en,actualizada_en FROM rutaec.valoraciones_viaje WHERE boleto_id=${id}::uuid AND usuario_id=${s.id}::uuid`;
  res.json({
    datos: {
      valoracion: valoracion || null,
      puedeValorar: x.puede,
      motivo: x.motivo,
      finalizaEn: x.fin,
    },
  });
});
router.put("/boletos/:id", async (req, res) => {
  const id = String(req.params.id),
    s = res.locals.sesion,
    b = req.body;
  exigir(UUID.test(id), "Boleto inválido.");
  exigir(s.rol === "usuario", "Solo el comprador puede valorar.", 403);
  exigir(
    b &&
      Number.isInteger(b.puntuacion) &&
      b.puntuacion >= 1 &&
      b.puntuacion <= 5,
    "Selecciona una puntuación de 1 a 5.",
  );
  exigir(
    typeof b.comentario === "string" && b.comentario.trim().length <= 1000,
    "El comentario admite hasta 1000 caracteres.",
  );
  exigir(!contieneContacto(b.comentario), "Retira correos, teléfonos o documentos del comentario antes de publicarlo.");
  exigir(Number.isInteger(b.version) && b.version >= 0, "Versión requerida.");
  const valoracion = await prisma.$transaction(async (tx) => {
    const x = await contexto(id, s.id, tx, true);
    exigir(x.puede, x.motivo, 409);
    await tx.$queryRaw`SELECT set_config('app.usuario_id',${s.id},true)`;
    const filas =
      b.version === 0
        ? await tx.$queryRaw<
            any[]
          >`INSERT INTO rutaec.valoraciones_viaje(boleto_id,usuario_id,cooperativa_id,viaje_id,puntuacion,comentario)
          VALUES(${id}::uuid,${s.id}::uuid,${x.cooperativa_id}::uuid,${x.viaje_id}::uuid,${b.puntuacion},${b.comentario.trim()}) ON CONFLICT(boleto_id) DO NOTHING RETURNING id,puntuacion,comentario,version,oculta`
        : await tx.$queryRaw<
            any[]
          >`UPDATE rutaec.valoraciones_viaje SET puntuacion=${b.puntuacion},comentario=${b.comentario.trim()},version=version+1,actualizada_en=clock_timestamp()
          WHERE boleto_id=${id}::uuid AND usuario_id=${s.id}::uuid AND version=${b.version} RETURNING id,puntuacion,comentario,version,oculta`;
    exigir(
      filas.length,
      "La valoración cambió en otra ventana. Recarga antes de guardar.",
      409,
    );
    return filas[0];
  });
  res.json({ datos: { valoracion, puedeValorar: true, motivo: "" } });
});
router.get("/gestion", async (req, res) => {
  const s = res.locals.sesion;
  exigir(
    ["admin", "cooperativa"].includes(s.rol),
    "Acceso reservado a administración o al gerente.",
    403,
  );
  const coop =
    s.rol === "admin"
      ? req.query.cooperativaId
        ? String(req.query.cooperativaId)
        : null
      : s.coopId;
  exigir(
    s.rol === "admin" || (coop && UUID.test(coop)),
    "Cooperativa no asignada.",
    403,
  );
  exigir(!coop || UUID.test(coop), "Cooperativa inválida.");
  const pagina = Number(req.query.pagina || 1);
  exigir(
    Number.isInteger(pagina) && pagina >= 1 && pagina <= 100000,
    "Página inválida.",
  );
  const filtro = req.query.estado || "todas";
  exigir(
    ["todas", "visibles", "ocultas"].includes(String(filtro)),
    "Filtro inválido.",
  );
  const filas = await prisma.$queryRaw<
    any[]
  >`SELECT x.id,x.puntuacion,x.comentario,x.oculta,x.motivo_moderacion,x.version,x.creada_en,x.cooperativa_id,co.nombre_comercial,
    (b.estado='EMITIDO' AND c.estado='CONFIRMADA' AND d.estado='CONFIRMADO' AND v.estado<>'CANCELADO') AS boleto_vigente
    FROM rutaec.valoraciones_viaje x JOIN rutaec.cooperativas co ON co.id=x.cooperativa_id JOIN rutaec.boletos b ON b.id=x.boleto_id
    JOIN rutaec.compras c ON c.id=b.compra_id JOIN rutaec.detalle_compra d ON d.id=b.detalle_id JOIN rutaec.viajes v ON v.id=x.viaje_id
    WHERE (${coop}::uuid IS NULL OR x.cooperativa_id=${coop}::uuid)
    AND (${String(filtro)}='todas' OR (${String(filtro)}='ocultas' AND x.oculta) OR (${String(filtro)}='visibles' AND NOT x.oculta))
    ORDER BY x.creada_en DESC,x.id DESC LIMIT 21 OFFSET ${(pagina - 1) * 20}`;
  res.json({
    datos: { filas: filas.slice(0, 20), hayMas: filas.length > 20, pagina },
  });
});
router.patch("/gestion/:id", async (req, res) => {
  const s = res.locals.sesion,
    id = String(req.params.id),
    b = req.body;
  exigir(
    ["admin", "cooperativa"].includes(s.rol),
    "Acceso reservado a moderación.",
    403,
  );
  exigir(UUID.test(id), "Valoración inválida.");
  exigir(
    b && typeof b.oculta === "boolean" && Number.isInteger(b.version),
    "Datos de moderación inválidos.",
  );
  exigir(
    typeof b.motivo === "string" &&
      b.motivo.trim().length >= 3 &&
      b.motivo.trim().length <= 500,
    "Escribe el motivo de moderación (3 a 500 caracteres).",
  );
  const datos = await prisma.$transaction(async (tx) => {
    const [x] = await tx.$queryRaw<
      any[]
    >`SELECT cooperativa_id FROM rutaec.valoraciones_viaje WHERE id=${id}::uuid FOR UPDATE`;
    exigir(
      x && (s.rol === "admin" || x.cooperativa_id === s.coopId),
      "Valoración no encontrada.",
      404,
    );
    await tx.$queryRaw`SELECT set_config('app.usuario_id',${s.id},true)`;
    const [fila] = await tx.$queryRaw<
      any[]
    >`UPDATE rutaec.valoraciones_viaje SET oculta=${b.oculta},motivo_moderacion=${b.motivo.trim()},moderado_por=${s.id}::uuid,moderado_en=clock_timestamp(),version=version+1
      WHERE id=${id}::uuid AND version=${b.version} RETURNING id,oculta,version`;
    exigir(fila, "La valoración cambió. Actualiza el listado.", 409);
    return fila;
  });
  res.json({ datos });
});
router.use(errorAmpliacion);
export default router;
