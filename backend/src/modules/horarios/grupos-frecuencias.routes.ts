import { Router } from 'express';
import { prisma } from '../../lib/prisma.js';
import { autenticar } from '../../middlewares/autenticacion.js';
import { autorizarRoles } from '../../middlewares/autorizacion.js';
import { ErrorHorarios } from './horarios.service.js';
import { hoyEn } from './horarios.programacion.js';

const router = Router();
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
router.use('/grupos-frecuencias', ...autenticar, autorizarRoles('cooperativa'));
router.get('/grupos-frecuencias', async (_req, res) => {
  const coop = res.locals.sesion.coopId;
  if (!coop) throw new ErrorHorarios(403, 'Tu cuenta no tiene cooperativa asignada');
  const [grupos, frecuencias] = await Promise.all([
    prisma.grupos_buses.findMany({ where: { cooperativa_id: coop }, orderBy: { nombre: 'asc' }, include: {
      grupos_frecuencias: { select: { frecuencia_id: true } }, _count: { select: { buses: true } },
    } }),
    prisma.frecuencias.findMany({ where: { cooperativa_id: coop }, orderBy: { codigo: 'asc' }, include: { rutas: { select: { nombre: true, activa: true } }, resoluciones: true } }),
  ]);
  const hoy = new Date(hoyEn('America/Guayaquil') + 'T00:00:00.000Z');
  res.json({ datos: { grupos: grupos.map(g => ({ id: g.id, nombre: g.nombre, tipo: g.tipo, activo: g.activo, buses: g._count.buses, frecuencia_ids: g.grupos_frecuencias.map(a => a.frecuencia_id) })),
    frecuencias: frecuencias.map(f => ({ id: f.id, codigo: f.codigo, ruta: f.rutas.nombre, hora_salida: f.hora_salida.toISOString().slice(11,16),
      disponible: f.activa && f.rutas.activa && f.resoluciones.vigente_desde <= hoy && (!f.resoluciones.vigente_hasta || f.resoluciones.vigente_hasta >= hoy),
      resolucion: f.resoluciones.numero,
    })) } });
});
router.put('/grupos-frecuencias/:grupoId', async (req, res) => {
  const coop = res.locals.sesion.coopId, grupoId = String(req.params.grupoId);
  if (!coop) throw new ErrorHorarios(403, 'Tu cuenta no tiene cooperativa asignada');
  const ids = req.body?.frecuencia_ids;
  if (!UUID.test(grupoId) || !Array.isArray(ids) || ids.length > 500 || ids.some(id => typeof id !== 'string' || !UUID.test(id))) throw new ErrorHorarios(400, 'Selecciona frecuencias válidas (máximo 500)');
  const unicas = [...new Set<string>(ids.map((id: string) => id.toLowerCase()))];
  await prisma.$transaction(async tx => {
    const [grupo] = await tx.$queryRaw<{ activo: boolean }[]>`SELECT activo FROM rutaec.grupos_buses WHERE id=${grupoId}::uuid AND cooperativa_id=${coop}::uuid FOR UPDATE`;
    if (!grupo) throw new ErrorHorarios(404, 'El grupo no existe en tu cooperativa');
    if (!grupo.activo && unicas.length) throw new ErrorHorarios(409, 'Activa el grupo antes de autorizar frecuencias');
    const hoy = new Date(hoyEn('America/Guayaquil') + 'T00:00:00.000Z');
    const validas = await tx.frecuencias.count({ where: { id: { in: unicas }, cooperativa_id: coop, activa: true, rutas: { activa: true },
      resoluciones: { vigente_desde: { lte: hoy }, OR: [{ vigente_hasta: null }, { vigente_hasta: { gte: hoy } }] },
    } });
    if (validas !== unicas.length) throw new ErrorHorarios(400, 'Todas las frecuencias deben pertenecer a tu cooperativa, estar activas y tener resolución vigente');
    await tx.grupos_frecuencias.deleteMany({ where: { grupo_id: grupoId, cooperativa_id: coop, frecuencia_id: { notIn: unicas } } });
    if (unicas.length) await tx.grupos_frecuencias.createMany({ data: unicas.map(frecuencia_id => ({ grupo_id: grupoId, frecuencia_id, cooperativa_id: coop })), skipDuplicates: true });
  });
  res.json({ mensaje: 'Frecuencias autorizadas actualizadas. Los viajes existentes se conservan.' });
});
router.use('/grupos-frecuencias', (error: unknown, _req: import('express').Request, res: import('express').Response, _next: import('express').NextFunction) => {
  if (error && typeof error === 'object' && 'code' in error && ['P2003', 'P2025', 'P2034'].includes(String(error.code))) {
    res.status(409).json({ error: 'La configuración cambió mientras guardabas. Actualiza las frecuencias y vuelve a intentarlo.' }); return;
  }
  if (!(error instanceof ErrorHorarios)) console.error('[grupos-frecuencias]', error);
  res.status(error instanceof ErrorHorarios ? error.estado : 500).json({ error: error instanceof ErrorHorarios ? error.message : 'No se pudieron guardar las autorizaciones' });
});
export default router;
