import { Router } from "express";
import { autenticar } from "../../middlewares/autenticacion.js";
import { autorizarRoles } from "../../middlewares/autorizacion.js";
import { guardarServicio, obtenerServicios, eliminarServicio } from './servicio-operativo.controller.js';
import {
  editarRuta,
  obtenerCiudades,
  obtenerRutas,
  obtenerTerminales,
  registrarRuta,
} from "./rutas.controller.js";

const router = Router();

const soloGestion = [...autenticar, autorizarRoles("cooperativa")];

router.get("/", ...autenticar, autorizarRoles("admin", "cooperativa"), obtenerRutas);
router.get("/ciudades", obtenerCiudades);
router.get("/terminales", obtenerTerminales);
router.post("/", ...soloGestion, registrarRuta);
router.post('/servicios', ...soloGestion, guardarServicio);
router.get('/servicios', ...soloGestion, obtenerServicios);
router.put('/servicios/:frecuenciaId', ...soloGestion, guardarServicio);
router.delete('/servicios/:frecuenciaId', ...soloGestion, eliminarServicio);
router.delete('/:rutaId', ...soloGestion, eliminarServicio);
router.put("/:id", ...soloGestion, editarRuta);

export default router;
