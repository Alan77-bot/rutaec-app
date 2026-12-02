import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { cambiarEstadoChofer, registrarChofer } from "./choferes.service.js";

const COOP = "550e8400-e29b-41d4-a716-446655440000";
const valido = {
  nombres: "Marco",
  apellidos: "Villacres",
  correo: "marco@example.com",
  numero_documento: "1799991002",
  telefono: "0991001002",
  clave: "Una-clave-segura-2026",
};

// Estas reglas se comprueban antes de tocar la base de datos.
describe("registro de choferes", () => {
  it("rechaza campos de más o de menos", async () => {
    await assert.rejects(registrarChofer(COOP, { ...valido, rol: "GERENTE" }), { estado: 400 });
    const { clave: _clave, ...sinClave } = valido;
    await assert.rejects(registrarChofer(COOP, sinClave), { estado: 400 });
    await assert.rejects(registrarChofer(COOP, null), { estado: 400 });
  });

  it("valida correo, cédula, celular y contraseña", async () => {
    await assert.rejects(registrarChofer(COOP, { ...valido, correo: "sin-arroba" }), /correo/);
    await assert.rejects(registrarChofer(COOP, { ...valido, correo: "marco@uta..edu.ec" }), /correo/);
    await assert.rejects(registrarChofer(COOP, { ...valido, numero_documento: "12345" }), /cédula/);
    await assert.rejects(registrarChofer(COOP, { ...valido, telefono: "0712345678" }), /celular/);
    await assert.rejects(registrarChofer(COOP, { ...valido, clave: "corta" }), /12 caracteres/);
  });
});

describe("estado de un chofer", () => {
  it("exige un identificador válido y activo booleano", async () => {
    await assert.rejects(cambiarEstadoChofer(COOP, "no-es-uuid", { activo: false }), { estado: 400 });
    await assert.rejects(cambiarEstadoChofer(COOP, COOP, { activo: "no" }), { estado: 400 });
    await assert.rejects(cambiarEstadoChofer(COOP, COOP, { activo: true, rol: "x" }), { estado: 400 });
  });
});
