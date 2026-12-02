import { obtenerTransporte } from "./correo.transporte.js";
import { enmascararCorreo, normalizarCorreo } from "./correo.validacion.js";

// Envío único de los correos de cuenta (verificación, recuperación y cambio de correo).
// Antes cada servicio enviaba por su cuenta y ocultaba la causa del fallo; aquí se
// clasifica para mostrar un mensaje correcto y dejar un diagnóstico en el servidor.

export type CausaFalloCorreo =
  | "CONFIGURACION" // credenciales SMTP del remitente rechazadas o ausentes
  | "SERVICIO_NO_DISPONIBLE" // no se pudo conectar con el servidor de correo
  | "RECHAZO_TEMPORAL" // el servidor pidió reintentar más tarde (códigos 4xx)
  | "DESTINATARIO_RECHAZADO" // el servidor rechazó la dirección de destino (códigos 5xx)
  | "DESCONOCIDA";

export class ErrorEnvioCorreo extends Error {
  constructor(
    public causa: CausaFalloCorreo,
    mensaje: string
  ) {
    super(mensaje);
  }
}

type ErrorSmtp = { code?: unknown; responseCode?: unknown; command?: unknown; message?: unknown };

const ERRORES_DE_CONEXION = new Set(["ECONNECTION", "ETIMEDOUT", "ESOCKET", "EDNS", "ECONNRESET", "ECONNREFUSED", "ENOTFOUND"]);

/** Clasifica un error de nodemailer sin mirar el dominio del destinatario. */
export function clasificarFalloSmtp(error: unknown): CausaFalloCorreo {
  if (error instanceof ErrorEnvioCorreo) return error.causa;
  const e = (error ?? {}) as ErrorSmtp;
  const codigo = typeof e.code === "string" ? e.code : "";
  const respuesta = typeof e.responseCode === "number" ? e.responseCode : 0;
  const texto = typeof e.message === "string" ? e.message : "";

  if (codigo === "EAUTH" || respuesta === 530 || respuesta === 534 || respuesta === 535) return "CONFIGURACION";
  if (/Falta configurar SMTP/.test(texto)) return "CONFIGURACION";
  if (ERRORES_DE_CONEXION.has(codigo) || respuesta === 421) return "SERVICIO_NO_DISPONIBLE";
  if (respuesta >= 400 && respuesta < 500) return "RECHAZO_TEMPORAL";
  if (codigo === "EENVELOPE" || (respuesta >= 500 && respuesta < 600)) return "DESTINATARIO_RECHAZADO";
  return "DESCONOCIDA";
}

/**
 * true cuando el servidor del destinatario rechazó la dirección: conviene pedir que la
 * revise. En cualquier otro caso el problema es del servicio y basta con reintentar.
 */
export function esRechazoDelDestinatario(error: unknown): boolean {
  return clasificarFalloSmtp(error) === "DESTINATARIO_RECHAZADO";
}

export type MotivoCorreo = "verificacion" | "recuperacion" | "cambio-correo" | "prueba";

export async function enviarCorreoCuenta(opciones: {
  para: string;
  asunto: string;
  texto: string;
  motivo: MotivoCorreo;
}): Promise<void> {
  const destinatario = normalizarCorreo(opciones.para);
  if (!destinatario) {
    throw new ErrorEnvioCorreo("DESTINATARIO_RECHAZADO", "El correo de destino no es válido.");
  }

  try {
    const { transporte, usuario } = obtenerTransporte();
    const resultado = await transporte.sendMail({
      from: { name: "RutaEC", address: usuario },
      to: { address: destinatario, name: "" },
      subject: opciones.asunto,
      text: opciones.texto,
      // Identifica el mensaje como automático (RFC 3834) para que no se respondan
      // ni se generen avisos de ausencia hacia la cuenta remitente.
      headers: { "Auto-Submitted": "auto-generated" },
    });

    if (resultado.accepted.length === 0) {
      throw new ErrorEnvioCorreo("DESTINATARIO_RECHAZADO", "El servidor no aceptó el destinatario.");
    }
  } catch (error) {
    const causa = clasificarFalloSmtp(error);
    const e = (error ?? {}) as ErrorSmtp;
    // Diagnóstico para el equipo: sin el código, el enlace ni las credenciales.
    console.error(
      `[correo] motivo=${opciones.motivo} destino=${enmascararCorreo(destinatario)} causa=${causa}` +
        (typeof e.code === "string" ? ` codigo=${e.code}` : "") +
        (typeof e.responseCode === "number" ? ` respuesta=${e.responseCode}` : "") +
        (typeof e.command === "string" ? ` comando=${e.command}` : "")
    );
    throw error instanceof ErrorEnvioCorreo ? error : new ErrorEnvioCorreo(causa, "No se pudo enviar el correo.");
  }
}
