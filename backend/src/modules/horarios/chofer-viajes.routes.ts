import { Router, type ErrorRequestHandler } from 'express';
import { autenticar } from '../../middlewares/autenticacion.js';
import { autorizarRoles } from '../../middlewares/autorizacion.js';
import { exigirOrigen } from '../pagos/origen.js';
import { ErrorHorarios } from './horarios.service.js';
import { hoyEn } from './horarios.programacion.js';
import { cambiarChoferViaje, consultarViajeChofer, gestionChoferViaje, listarViajesChofer } from './chofer-viajes.service.js';

const errores: ErrorRequestHandler = (error, _req, res, _next) => {
  if (error instanceof ErrorHorarios) { res.status(error.estado).json({ error: error.message }); return; }
  const e = error as { code?: string; meta?: { code?: string } };
  if (['P2002', 'P2034', '23505', '40P01'].includes(e.code ?? '') || ['23505', '40P01'].includes(e.meta?.code ?? '')) {
    res.status(409).json({ error: 'Cambió la asignación. Actualiza el viaje antes de reintentar.' }); return;
  }
  console.error('[chofer-viajes] No se pudo consultar o actualizar la asignación.');
  res.status(500).json({ error: 'No se pudo completar la operación de viajes asignados.' });
};
export const gestionChoferViajesRoutes = Router();
gestionChoferViajesRoutes.use('/planificacion/viajes', ...autenticar, autorizarRoles('cooperativa'));
gestionChoferViajesRoutes.get('/planificacion/viajes/:id/chofer', async (req, res) => {
  res.json({ datos: await gestionChoferViaje(res.locals.sesion.coopId, String(req.params.id)) });
});
gestionChoferViajesRoutes.put('/planificacion/viajes/:id/chofer', exigirOrigen, async (req, res) => {
  const s = res.locals.sesion;
  res.json({ datos: await cambiarChoferViaje(s.coopId, s.id, String(req.params.id), req.body ?? {}) });
});
gestionChoferViajesRoutes.use('/planificacion/viajes', errores);

const router = Router();
router.use(...autenticar, autorizarRoles('chofer'));
router.get('/viajes', async (req, res) => {
  const s = res.locals.sesion, desde = String(req.query.desde ?? hoyEn('America/Guayaquil'));
  const hasta = String(req.query.hasta ?? desde);
  res.json({ datos: await listarViajesChofer(s.coopId, s.id, desde, hasta) });
});
router.get('/viajes/:id', async (req, res) => {
  const s = res.locals.sesion;
  res.json({ datos: await consultarViajeChofer(s.coopId, s.id, String(req.params.id)) });
});
router.use(errores);
export default router;
