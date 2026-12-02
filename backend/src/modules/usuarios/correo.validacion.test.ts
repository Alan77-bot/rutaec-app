import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { enmascararCorreo, esCorreoValido, normalizarCorreo } from "./correo.validacion.js";
import { clasificarFalloSmtp, ErrorEnvioCorreo, esRechazoDelDestinatario } from "./correo.envio.js";

describe("regla única de correo (CC-09)", () => {
  it("acepta cualquier proveedor con la misma regla", () => {
    for (const correo of [
      "persona@gmail.com",
      "persona@outlook.com",
      "persona@hotmail.com",
      "persona@hotmail.es",
      "persona@live.com",
      "persona@yahoo.es",
      "estudiante@uta.edu.ec",
      "docente@espe.edu.ec",
      "nombre.apellido@correo.uta.edu.ec",
      "usuario+rutaec@gmail.com",
      "o'neil@empresa.com.ec",
      "a_b-c@sub-dominio.ec",
    ]) {
      assert.equal(esCorreoValido(correo), true, correo);
    }
  });

  it("normaliza espacios y mayúsculas sin cambiar el proveedor", () => {
    assert.equal(normalizarCorreo("  Persona.Uno@Outlook.COM "), "persona.uno@outlook.com");
    assert.equal(normalizarCorreo("ESTUDIANTE@UTA.EDU.EC"), "estudiante@uta.edu.ec");
  });

  it("rechaza solo direcciones mal escritas", () => {
    for (const correo of [
      "",
      "sin-arroba.com",
      "dos@@gmail.com",
      "a@b@gmail.com",
      "@gmail.com",
      "persona@",
      "persona@gmail",
      "persona@gmail.c",
      "persona@gmail.123",
      "persona@uta..edu.ec",
      "persona@.gmail.com",
      "persona@gmail.com.",
      ".persona@gmail.com",
      "persona.@gmail.com",
      "per..sona@gmail.com",
      "per sona@gmail.com",
      "persona@-gmail.com",
      "persona@gmail-.com",
      `${"a".repeat(65)}@gmail.com`,
      `persona@${"a".repeat(250)}.com`,
    ]) {
      assert.equal(esCorreoValido(correo), false, correo);
    }
    assert.equal(normalizarCorreo(42), null);
    assert.equal(normalizarCorreo(null), null);
  });

  it("enmascara el correo para los registros del servidor", () => {
    assert.equal(enmascararCorreo("persona@outlook.com"), "pe***@outlook.com");
  });
});

describe("clasificación de fallos de envío (CC-09)", () => {
  it("distingue configuración, servicio, rechazo temporal y destinatario", () => {
    assert.equal(clasificarFalloSmtp({ code: "EAUTH", responseCode: 535 }), "CONFIGURACION");
    assert.equal(clasificarFalloSmtp(new Error("Falta configurar SMTP_USER o SMTP_PASS en el backend.")), "CONFIGURACION");
    assert.equal(clasificarFalloSmtp({ code: "ETIMEDOUT" }), "SERVICIO_NO_DISPONIBLE");
    assert.equal(clasificarFalloSmtp({ code: "ECONNECTION" }), "SERVICIO_NO_DISPONIBLE");
    assert.equal(clasificarFalloSmtp({ responseCode: 421 }), "SERVICIO_NO_DISPONIBLE");
    assert.equal(clasificarFalloSmtp({ responseCode: 450, command: "RCPT TO" }), "RECHAZO_TEMPORAL");
    assert.equal(clasificarFalloSmtp({ code: "EENVELOPE", responseCode: 553, command: "RCPT TO" }), "DESTINATARIO_RECHAZADO");
    assert.equal(clasificarFalloSmtp({ responseCode: 550 }), "DESTINATARIO_RECHAZADO");
    assert.equal(clasificarFalloSmtp(new Error("algo raro")), "DESCONOCIDA");
    assert.equal(clasificarFalloSmtp(undefined), "DESCONOCIDA");
  });

  it("solo pide revisar la dirección cuando el destino la rechazó", () => {
    assert.equal(esRechazoDelDestinatario({ responseCode: 550 }), true);
    assert.equal(esRechazoDelDestinatario(new ErrorEnvioCorreo("DESTINATARIO_RECHAZADO", "x")), true);
    assert.equal(esRechazoDelDestinatario({ code: "EAUTH" }), false);
    assert.equal(esRechazoDelDestinatario({ code: "ETIMEDOUT" }), false);
  });
});
