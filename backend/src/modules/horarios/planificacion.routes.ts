import { Router } from 'express';
import { prisma } from '../../lib/prisma.js';
import { autenticar } from '../../middlewares/autenticacion.js';
import { autorizarRoles } from '../../middlewares/autorizacion.js';
import { fechasDeOperacion, hoyEn } from './horarios.programacion.js';
import { validarProgramacionConfigurada } from './horarios.validacion.js';
import { ErrorHorarios } from './horarios.service.js';
import { listarBuses, listarViajes, programarViajes } from './horarios.viajes.js';
import { consultarMatriz, rangoMatriz } from './matriz.service.js';
import { proponerRotacion } from './rotacion.service.js';
import { consultarProgramacion, guardarProgramacion, listarProgramaciones, publicarProgramacion } from './programaciones.service.js';
import { generarPdfProgramacion } from './programacion.pdf.js';

const router = Router();
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
router.use('/planificacion', ...autenticar, autorizarRoles('cooperativa'));
router.get('/planificacion/grupos',async(_req,res)=>{
  const coop=res.locals.sesion.coopId;
  if(!coop) throw new ErrorHorarios(403,'Cooperativa no asignada.');
  const grupos=await prisma.grupos_buses.findMany({where:{cooperativa_id:coop},select:{id:true,nombre:true,tipo:true,activo:true},orderBy:{nombre:'asc'}});
  res.json({datos:grupos});
});
router.get('/planificacion', async (req, res) => {
  const coop = res.locals.sesion.coopId;
  if (!coop) throw new ErrorHorarios(403,'Cooperativa no asignada.');
  const desde = String(req.query.desde || hoyEn('America/Guayaquil')), hasta = String(req.query.hasta || desde);
  rangoMatriz(desde,hasta);
  if(req.query.grupo_id!==undefined) {
    const grupoId=String(req.query.grupo_id);
    if(!uuid.test(grupoId)) throw new ErrorHorarios(400,'Selecciona un grupo válido');
    const [matriz,buses]=await Promise.all([consultarMatriz(coop,grupoId,desde,hasta),listarBuses(coop)]);
    res.json({datos:{...matriz,buses:buses.filter(b=>b.grupo_id===grupoId)}});return;
  }
  const inicio = new Date(desde + 'T00:00:00-05:00'), fin = new Date(hasta + 'T23:59:59-05:00');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(desde) || !/^\d{4}-\d{2}-\d{2}$/.test(hasta) || !Number.isFinite(+inicio) || !Number.isFinite(+fin) || fin < inicio || +fin - +inicio > 32 * 86400000) throw new ErrorHorarios(400,'Selecciona un rango de hasta 31 días.');
  const [buses, viajes, agenda] = await Promise.all([
    listarBuses(coop), listarViajes(desde,hasta,coop),
    prisma.agenda_bus.findMany({ where: { cooperativa_id: coop, activa: true, tipo: { in: ['DESCANSO','MANTENIMIENTO'] }, inicio: { lte: fin }, fin: { gte: inicio } }, select: { id:true,bus_id:true,tipo:true,inicio:true,fin:true,motivo:true } }),
  ]);
  res.json({ datos: { buses, viajes, agenda } });
});
router.get('/planificacion/programaciones',async(req,res)=>{
  const coop=res.locals.sesion.coopId;
  if(!coop) throw new ErrorHorarios(403,'Cooperativa no asignada.');
  res.json({datos:await listarProgramaciones(coop,String(req.query.grupo_id??''))});
});
router.get('/planificacion/programaciones/:id/pdf',async(req,res)=>{
  const coop=res.locals.sesion.coopId;
  if(!coop) throw new ErrorHorarios(403,'Cooperativa no asignada.');
  const id=String(req.params.id),pdf=await generarPdfProgramacion(coop,id);
  res.setHeader('Cache-Control','private, no-store');res.type('application/pdf');
  res.setHeader('Content-Disposition',`attachment; filename="hoja-ruta-${id}.pdf"`);
  res.send(pdf);
});
router.get('/planificacion/programaciones/:id',async(req,res)=>{
  const coop=res.locals.sesion.coopId;
  if(!coop) throw new ErrorHorarios(403,'Cooperativa no asignada.');
  res.json({datos:await consultarProgramacion(coop,String(req.params.id))});
});
router.post('/planificacion/programaciones',async(req,res)=>{
  const s=res.locals.sesion;
  if(!s.coopId) throw new ErrorHorarios(403,'Cooperativa no asignada.');
  res.status(201).json({datos:await guardarProgramacion(s.coopId,s.id,req.body??{})});
});
router.put('/planificacion/programaciones/:id',async(req,res)=>{
  const s=res.locals.sesion;
  if(!s.coopId) throw new ErrorHorarios(403,'Cooperativa no asignada.');
  res.json({datos:await guardarProgramacion(s.coopId,s.id,req.body??{},String(req.params.id))});
});
router.post('/planificacion/programaciones/:id/publicar',async(req,res)=>{
  const s=res.locals.sesion;
  if(!s.coopId) throw new ErrorHorarios(403,'Cooperativa no asignada.');
  res.json({datos:await publicarProgramacion(s.coopId,s.id,String(req.params.id),req.body??{})});
});
router.post('/planificacion/propuesta',async(req,res)=>{
  const coop=res.locals.sesion.coopId;
  if(!coop) throw new ErrorHorarios(403,'Cooperativa no asignada.');
  res.json({datos:await proponerRotacion(coop,req.body)});
});
router.post('/planificacion/rotar', async (req,res) => {
  const s = res.locals.sesion, b = req.body;
  if (!s.coopId) throw new ErrorHorarios(403,'Cooperativa no asignada.');
  if (!Array.isArray(b?.bus_ids) || !b.bus_ids.length || b.bus_ids.length > 50 || b.bus_ids.some((id: unknown) => typeof id !== 'string' || !uuid.test(id)) || new Set(b.bus_ids).size !== b.bus_ids.length) throw new ErrorHorarios(400,'Selecciona entre uno y cincuenta buses distintos.');
  let datos; try { datos = validarProgramacionConfigurada({ ...b, bus_id: b.bus_ids[0] }, hoyEn('America/Guayaquil')); } catch(e) { throw new ErrorHorarios(400,(e as Error).message); }
  const frecuencia = await prisma.frecuencias.findFirst({ where: { id: datos.frecuencia_id, cooperativa_id: s.coopId, activa: true }, include: { dias_frecuencia:true } });
  if (!frecuencia) throw new ErrorHorarios(404,'Frecuencia activa no encontrada en tu cooperativa.');
  const buses = await listarBuses(s.coopId);
  const elegidos = b.bus_ids as string[];
  if (elegidos.some(id => !buses.some(bus => bus.id === id && bus.estado === 'ACTIVO' && bus.asientos_activos === bus.capacidad))) throw new ErrorHorarios(400,'Todos los buses deben estar activos y tener su distribución completa.');
  if (elegidos.some(id => !buses.some(bus => bus.id === id && bus.grupo_activo && bus.frecuencia_ids.includes(frecuencia.id)))) throw new ErrorHorarios(400,'La frecuencia debe estar autorizada para el grupo de cada bus seleccionado. Configura Grupos de buses.');
  const fechas = fechasDeOperacion(datos.desde,datos.hasta,frecuencia.dias_frecuencia.map(d => d.dia_iso));
  if (!fechas.length) throw new ErrorHorarios(400,'La frecuencia no opera en el rango seleccionado.');
  const creados: { id:string;fecha:string;salida:string;llegada:string;asientos:number }[] = [], omitidos: {fecha:string;motivo:string}[] = [];
  let siguiente = 0;
  for (const fecha of fechas) {
    let creado = false, motivo = 'No hay buses disponibles.';
    for (let intento = 0; intento < elegidos.length; intento++) {
      const indice = (siguiente + intento) % elegidos.length;
      try {
        const salida = await programarViajes({ ...datos, bus_id: elegidos[indice], desde: fecha, hasta: fecha }, s.id, s.coopId);
        if (salida.creados.length) { creados.push(...salida.creados); siguiente = (indice + 1) % elegidos.length; creado = true; break; }
        motivo = salida.omitidos[0]?.motivo || motivo;
      } catch(e) { motivo = e instanceof Error ? e.message : motivo; }
    }
    if (!creado) omitidos.push({fecha,motivo});
  }
  res.status(creados.length ? 201 : 200).json({ mensaje: `Se programaron ${creados.length} viajes con rotación de buses.`, datos: { creados,omitidos } });
});
router.use('/planificacion', (e: unknown, _req: import('express').Request, res: import('express').Response, _next: import('express').NextFunction) => {
  if(e instanceof ErrorHorarios) {res.status(e.estado).json({error:e.message});return;}
  const codigo=(e as {code?:string;meta?:{code?:string}})?.code,sql=(e as {meta?:{code?:string}})?.meta?.code;
  if(codigo==='P2034'||codigo==='P2002'||sql==='40001'||sql==='23505'||sql==='23P01'||sql==='40P01') {res.status(409).json({error:'La programación o disponibilidad cambió, o ya existe ese grupo y rango. Recupera el registro y revisa antes de reintentar. No se publicó parcialmente.'});return;}
  console.error('[planificacion]',e);res.status(500).json({error:'No se pudo completar la planificación. No se publicó parcialmente.'});
});
export default router;
