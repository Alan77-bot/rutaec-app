// Prueba la entrega de un correo de cuenta a cualquier proveedor (CC-09).
//
// Uso (desde backend/, con SMTP_USER y SMTP_PASS en backend/.env):
//   npm run correo:probar -- persona@outlook.com otra@uta.edu.ec
//
// Usa el mismo envío que la verificación, la recuperación y el cambio de correo.
// Solo envía a direcciones propias o autorizadas. No muestra credenciales ni
// códigos: que el servidor acepte el mensaje no prueba que llegó; la entrega se da
// por buena cuando la persona lo confirma en su bandeja (o en correo no deseado).
import { enviarCorreoCuenta, ErrorEnvioCorreo } from "../src/modules/usuarios/correo.envio.js";
import { enmascararCorreo, normalizarCorreo } from "../src/modules/usuarios/correo.validacion.js";

async function main() {
  const destinos = process.argv.slice(2);
  if (destinos.length === 0) {
    console.error("Indica uno o más correos: npm run correo:probar -- persona@outlook.com");
    process.exitCode = 1;
    return;
  }

  const hora = new Date().toLocaleString("es-EC", { timeZone: "America/Guayaquil" });
  let fallos = 0;

  for (const destino of destinos) {
    const correo = normalizarCorreo(destino);
    if (!correo) {
      console.log(`✖ ${destino}: el formato no es válido (no se envió).`);
      fallos++;
      continue;
    }

    try {
      await enviarCorreoCuenta({
        para: correo,
        motivo: "prueba",
        asunto: "Prueba de entrega de RutaEC",
        texto: [
          "Prueba de entrega — RutaEC",
          "",
          `Este mensaje se envió el ${hora} para comprobar que los correos de RutaEC llegan a tu bandeja.`,
          "Si lo encontraste en correo no deseado, márcalo como seguro.",
          "No necesitas responder.",
        ].join("\n"),
      });
      console.log(`✔ ${enmascararCorreo(correo)}: el servidor aceptó el mensaje. Confirma que llegó (revisa también correo no deseado).`);
    } catch (error) {
      const causa = error instanceof ErrorEnvioCorreo ? error.causa : "DESCONOCIDA";
      console.log(`✖ ${enmascararCorreo(correo)}: no se envió (causa: ${causa}).`);
      fallos++;
    }
  }

  process.exitCode = fallos ? 1 : 0;
}

await main();
