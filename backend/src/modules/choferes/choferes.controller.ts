import type { Request, Response } from "express";
import type { SesionAutenticada } from "../../middlewares/autenticacion.js";
import { comprobarGerente } from "../oficinistas/oficinistas.service.js";
import { cambiarEstadoChofer, listarChoferes, registrarChofer } from "./choferes.service.js";

function responderError(res: Response, error: unknown) {
  if (
    error &&
    typeof error === "object" &&
    "estado" in error &&
    "message" in error &&
    typeof error.estado === "number" &&
    typeof error.message === "string"
  ) {
    res.status(error.estado).json({ error: error.message });
    return;
  }

  console.error("[choferes]", error);
  res.status(500).json({ error: "No se pudo completar la operación." });
}

// La cooperativa siempre sale de la sesión del gerente, nunca de la petición.
async function ejecutar(
  res: Response,
  accion: (cooperativaId: string) => Promise<unknown>,
  estado = 200
) {
  try {
    const sesion = res.locals.sesion as SesionAutenticada;
    if (!sesion.coopId) {
      res.status(403).json({ error: "No tienes una cooperativa asignada." });
      return;
    }

    await comprobarGerente(sesion.id, sesion.coopId);
    res.status(estado).json({ datos: await accion(sesion.coopId) });
  } catch (error) {
    responderError(res, error);
  }
}

export async function obtenerChoferes(_req: Request, res: Response) {
  await ejecutar(res, listarChoferes);
}

export async function crearChofer(req: Request, res: Response) {
  await ejecutar(res, (cooperativaId) => registrarChofer(cooperativaId, req.body), 201);
}

export async function actualizarEstadoChofer(req: Request, res: Response) {
  await ejecutar(res, (cooperativaId) =>
    cambiarEstadoChofer(cooperativaId, String(req.params.id), req.body)
  );
}
