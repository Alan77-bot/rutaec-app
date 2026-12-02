import { enviarCorreoCuenta } from "./correo.envio.js";

export async function enviarCodigoCambioCorreo(destinatario: string, codigo: string): Promise<void> {
  await enviarCorreoCuenta({
    para: destinatario,
    motivo: "cambio-correo",
    asunto: "Confirma tu nuevo correo en RutaEC",
    texto: `Tu código para cambiar el correo de tu cuenta RutaEC es: ${codigo}\n\nVence en 15 minutos. Ingresa el código en Mi perfil. Tu correo anterior no cambia hasta confirmar. Si no solicitaste este cambio, ignora este mensaje.`,
  });
}
