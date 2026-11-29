import { Router } from "express";
import { autenticar } from "../../middlewares/autenticacion.js";
import { autorizarRoles } from "../../middlewares/autorizacion.js";
import { exigirOrigen } from "../pagos/origen.js";
import { actualizarEstadoChofer, crearChofer, obtenerChoferes } from "./choferes.controller.js";

const router = Router();

// Solo el gerente de la cooperativa administra a sus choferes.
router.use(...autenticar, autorizarRoles("cooperativa"));

router.get("/", obtenerChoferes);
router.post("/", exigirOrigen, crearChofer);
router.patch("/:id/estado", exigirOrigen, actualizarEstadoChofer);

export default router;
