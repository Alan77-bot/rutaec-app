import type { Request, Response } from 'express';
import type { SesionAutenticada } from '../../middlewares/autenticacion.js';
import { ErrorRutas } from './rutas.service.js';
import { ErrorHorarios, listarFrecuencias } from '../horarios/horarios.service.js';
import { guardarServicioOperativo, eliminarRegistroSinUso } from './servicio-operativo.service.js';

export async function eliminarServicio(req: Request, res: Response): Promise<void> {
  try {
    const sesion = res.locals.sesion as SesionAutenticada;
    await eliminarRegistroSinUso(req.params.frecuenciaId ? 'frecuencia' : 'ruta', String(req.params.frecuenciaId ?? req.params.rutaId), { rol: sesion.rol, coopId: sesion.coopId ?? null });
    res.status(200).json({ mensaje: 'Registro sin uso eliminado' });
  } catch (error) {
    if (error instanceof ErrorRutas) { res.status(error.estado).json({ error: error.message }); return; }
    console.error('Error al eliminar registro:', error);
    res.status(500).json({ error: 'No se pudo eliminar el registro' });
  }
}

export async function obtenerServicios(_req: Request, res: Response): Promise<void> {
  const sesion = res.locals.sesion as SesionAutenticada;
  if (!sesion.coopId) { res.status(403).json({ error: 'Tu cuenta no tiene cooperativa asignada' }); return; }
  try {
    const datos = await listarFrecuencias(undefined, sesion.coopId);
    res.status(200).json({ total: datos.length, datos });
  } catch (error) {
    console.error('Error al consultar servicios:', error);
    res.status(500).json({ error: 'No se pudieron consultar los servicios' });
  }
}

export async function guardarServicio(req: Request, res: Response): Promise<void> {
  try {
    const sesion = res.locals.sesion as SesionAutenticada;
    const datos = await guardarServicioOperativo(req.body, { rol: sesion.rol, coopId: sesion.coopId ?? null },
      req.params.frecuenciaId ? String(req.params.frecuenciaId) : undefined);
    res.status(req.params.frecuenciaId ? 200 : 201).json({ mensaje: 'Recorrido y frecuencia guardados', datos });
  } catch (error) {
    if (error instanceof ErrorRutas || error instanceof ErrorHorarios) {
      res.status(error.estado).json({ error: error.message });
      return;
    }
    console.error('Error al guardar servicio operativo:', error);
    res.status(500).json({ error: 'No se pudo guardar el servicio. No se aplicaron cambios.' });
  }
}
