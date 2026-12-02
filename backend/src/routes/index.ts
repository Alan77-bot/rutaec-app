import valoracionesRoutes from "../modules/valoraciones/valoraciones.routes.js";
import guardadoBusRoutes from "../modules/buses/flota.guardado.routes.js";
import planosRoutes from "../modules/buses/planos.routes.js";
import categoriasRoutes from "../modules/buses/categorias.routes.js";
import publicidadRoutes from "../modules/publicidad/publicidad.routes.js";
import { Router } from "express";

import usuariosRoutes from "../modules/usuarios/usuarios.routes.js";
import cooperativasRoutes from "../modules/cooperativas/cooperativas.routes.js";
import gerentesRoutes from "../modules/gerentes/gerentes.routes.js";
import rutasRoutes from "../modules/rutas/rutas.routes.js";
import horariosRoutes from "../modules/horarios/horarios.routes.js";
import oficinistasRoutes from "../modules/oficinistas/oficinistas.routes.js";
import reservasRoutes from "../modules/reservas/reservas.routes.js";
import usuariosAdminRoutes from "../modules/administracion/usuarios-admin.routes.js";
import ventanillaRoutes from "../modules/pagos/ventanilla.routes.js";
import boletosRoutes from "../modules/boletos/boletos.routes.js";
import recibosRoutes from "../modules/boletos/recibos.routes.js";
import avisosRoutes from "../modules/boletos/avisos.routes.js";
import busesRoutes from "../modules/buses/buses.routes.js";
import personalBusRoutes from "../modules/buses/personal.routes.js";
import reportesRoutes from '../modules/pagos/reportes.routes.js';
import pagosRoutes from "../modules/pagos/pagos.routes.js";
import cuentasPagoRoutes from "../modules/pagos/cuentas.routes.js";
import tarjetaDemoRoutes from "../modules/pagos/tarjeta.demo.routes.js";
import administracionRoutes from "../modules/administracion/administracion.routes.js";
import revisionesRoutes from "../modules/pagos/revisiones.routes.js";
import incidenciasRoutes from "../modules/pagos/incidencias.routes.js";
import choferesRoutes from "../modules/choferes/choferes.routes.js";
import choferViajesRoutes from "../modules/horarios/chofer-viajes.routes.js";
import destacadasRoutes from "../modules/publicidad/destacadas.routes.js";

const router = Router();
router.use("/flota", categoriasRoutes);
router.use("/flota", planosRoutes);
// La lectura pública debe resolverse antes del router de gestión autenticado.
router.use("/publicidad", destacadasRoutes);
router.use("/publicidad", publicidadRoutes);

router.use("/usuarios", usuariosRoutes);
router.use("/cooperativas", cooperativasRoutes);
router.use("/flota", guardadoBusRoutes);
router.use("/ventas", ventanillaRoutes);
router.use("/buses", busesRoutes);
router.use("/flota", personalBusRoutes);
router.use("/pagos", cuentasPagoRoutes);
router.use("/pagos", tarjetaDemoRoutes);
router.use("/rutas", rutasRoutes);
router.use("/pagos/revisiones", revisionesRoutes);
router.use("/incidencias", incidenciasRoutes);
router.use("/horarios", horariosRoutes);
router.use("/reservas", reservasRoutes);
router.use("/boletos", boletosRoutes);
router.use("/valoraciones", valoracionesRoutes);
router.use("/boletos", recibosRoutes);
router.use("/notificaciones", avisosRoutes);
router.use("/pagos", pagosRoutes);
router.use("/administracion", administracionRoutes);
router.use("/oficinistas", oficinistasRoutes);
router.use("/choferes", choferesRoutes);
router.use("/chofer", choferViajesRoutes);
router.use("/gerentes", gerentesRoutes);
router.use("/administracion/usuarios", usuariosAdminRoutes);

router.use('/reportes-operativos', reportesRoutes);

export default router;
