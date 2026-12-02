import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { SesionAutenticada } from "../../middlewares/autenticacion.js";
import { crearReserva } from "./gestion.service.js";

// Compra de varios pasajeros (CC-12): estas reglas se comprueban antes de tocar la
// base de datos, así que no hace falta preparar viajes ni asientos.

const CLIENTE = { id: "550e8400-e29b-41d4-a716-446655440002", rol: "usuario", coopId: null } as unknown as SesionAutenticada;
const ASIENTO_1 = "550e8400-e29b-41d4-a716-446655440101";
const ASIENTO_2 = "550e8400-e29b-41d4-a716-446655440102";

const pasajero = (asientoId: string, documento: string, tipoDocumento = "CEDULA", paisDocumento = "EC") => ({
  asientoId,
  nombres: "Ana",
  apellidos: "Prueba",
  tipoDocumento,
  paisDocumento,
  documento,
  fechaNacimiento: "1995-04-10",
});

const solicitud = (pasajeros: unknown[], extra: Record<string, unknown> = {}) => ({
  viajeId: "550e8400-e29b-41d4-a716-446655440010",
  claveIdempotencia: "550e8400-e29b-41d4-a716-446655440020",
  origen: "Ambato",
  destino: "Quito",
  pasajeros,
  ...extra,
});

describe("compra de varios pasajeros (CC-12)", () => {
  it("rechaza una cantidad que no coincide con los pasajeros enviados", async () => {
    await assert.rejects(
      crearReserva(CLIENTE, solicitud([pasajero(ASIENTO_1, "1710034065")], { cantidad: 2 })),
      { estado: 400, message: /cantidad de pasajeros no coincide/ }
    );
    await assert.rejects(
      crearReserva(CLIENTE, solicitud([pasajero(ASIENTO_1, "1710034065")], { cantidad: "1" })),
      { estado: 400 }
    );
  });

  it("rechaza el mismo asiento para dos pasajeros", async () => {
    await assert.rejects(
      crearReserva(CLIENTE, solicitud([pasajero(ASIENTO_1, "1710034065"), pasajero(ASIENTO_1, "AB1234", "PASAPORTE", "PE")], { cantidad: 2 })),
      { estado: 400, message: /mismo asiento/ }
    );
  });

  it("rechaza dos pasajeros con el mismo documento", async () => {
    await assert.rejects(
      crearReserva(CLIENTE, solicitud([pasajero(ASIENTO_1, "1710034065"), pasajero(ASIENTO_2, "1710034065")], { cantidad: 2 })),
      { estado: 400, message: /mismo documento/ }
    );
  });

  it("rechaza cero pasajeros o más de diez", async () => {
    await assert.rejects(crearReserva(CLIENTE, solicitud([])), { estado: 400 });
    const once = Array.from({ length: 11 }, (_, i) => pasajero(`550e8400-e29b-41d4-a716-4466554402${String(i).padStart(2, "0")}`, "1710034065"));
    await assert.rejects(crearReserva(CLIENTE, solicitud(once)), { estado: 400, message: /entre uno y diez/ });
  });
});
