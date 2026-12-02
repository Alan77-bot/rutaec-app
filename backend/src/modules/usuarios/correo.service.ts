import { enviarCorreoCuenta } from "./correo.envio.js";
import { esCorreoValido } from "./correo.validacion.js";

export async function enviarCodigoVerificacion(
  destinatario: string,
  codigo: string,
  venceEn: Date
): Promise<void> {
  const correo = destinatario.trim();

  if (!esCorreoValido(correo)) {
    throw new Error("El correo de destino no es válido.");
  }

  if (!/^\d{6}$/.test(codigo)) {
    throw new Error("El código debe contener seis dígitos.");
  }

  if (
    !Number.isFinite(venceEn.getTime()) ||
    venceEn.getTime() <= Date.now()
  ) {
    throw new Error("La fecha de vencimiento del código no es válida.");
  }

  const vencimiento = new Intl.DateTimeFormat("es-EC", {
    dateStyle: "short",
    timeStyle: "short",
    timeZone: "America/Guayaquil",
  }).format(venceEn);

  await enviarCorreoCuenta({
    para: correo,
    motivo: "verificacion",
    asunto: "Verifica tu correo en RutaEC",
    texto: [
      "Verificación de correo — RutaEC",
      "",
      `Tu código de verificación es: ${codigo}`,
      "",
      `Vence el ${vencimiento}, hora de Ecuador continental.`,
      "Ingresa este código en la pantalla de verificación.",
      "No compartas el código con otras personas.",
      "",
      "Si no solicitaste crear una cuenta, ignora este mensaje.",
    ].join("\n"),
  });
}
