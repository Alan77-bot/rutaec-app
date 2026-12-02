import { Router } from 'express';
import { autenticar } from '../../middlewares/autenticacion.js';
import { autorizarRoles } from '../../middlewares/autorizacion.js';
import { ErrorHorarios } from './horarios.service.js';
import { consultarTarifas, guardarTarifas } from './tarifas.service.js';
const router=Router();
router.use('/tarifas',...autenticar,autorizarRoles('cooperativa'));
router.use('/tarifas/:id',(req,res,next)=>{
  if(!res.locals.sesion.coopId) throw new ErrorHorarios(403,'Cooperativa no asignada');
  if(!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(String(req.params.id))) throw new ErrorHorarios(400,'Frecuencia inválida');
  next();
});
router.get('/tarifas/:id',async(req,res)=>{res.json({datos:await consultarTarifas(String(req.params.id),res.locals.sesion.coopId)});});
router.put('/tarifas/:id',async(req,res)=>{res.json({datos:await guardarTarifas(String(req.params.id),res.locals.sesion.coopId,req.body)});});
router.use('/tarifas',(error:unknown,_req:import('express').Request,res:import('express').Response,_next:import('express').NextFunction)=>{
  if(!(error instanceof ErrorHorarios)) console.error('[tarifas]',error);
  res.status(error instanceof ErrorHorarios?error.estado:500).json({error:error instanceof ErrorHorarios?error.message:'No se pudo completar la configuración de tarifas'});
});
export default router;
