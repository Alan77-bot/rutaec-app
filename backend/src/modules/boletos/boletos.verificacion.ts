import { prisma } from "../../lib/prisma.js";
import { Prisma } from '../../generated/prisma/client.js';
import { extraerToken } from "./boletos.qr.js";
import {
  ErrorBoleto,
  esUuid,
  type DatosEmision,
  type SesionBoletos,
} from "./boletos.service.js";

// Se puede abordar desde 3 horas antes de la salida hasta la llegada del bus.
const ANTES_DE_SALIDA_MS = 3 * 60 * 60 * 1000;

export type ResultadoVerificacion =
  | "VALIDO"
  | "ANULADO"
  | "YA_ABORDADO"
  | "VIAJE_INCORRECTO"
  | "VIAJE_CANCELADO"
  | "FUERA_DE_HORARIO"
  | "NO_ENCONTRADO";

type FilaVerificacion = {
  compra_id: string;
  id: string;
  codigo: string;
  estado: string;
  cooperativa_id: string;
  viaje_id: string;
  viaje_estado: string;
  datos_emision: DatosEmision;
  abordado_en: Date | null;
};

const MENSAJES: Record<ResultadoVerificacion, string> = {
  VALIDO: "Boleto válido. Puede abordar.",
  ANULADO: "El boleto fue anulado.",
  YA_ABORDADO: "Este boleto ya se utilizó para abordar.",
  VIAJE_INCORRECTO: "El boleto corresponde a otro viaje.",
  VIAJE_CANCELADO: "El viaje de este boleto fue cancelado.",
  FUERA_DE_HORARIO: "El boleto no está vigente en este horario.",
  NO_ENCONTRADO: "No existe un boleto con ese código.",
};

// Solo el personal de la cooperativa dueña del viaje (o el administrador) verifica boletos.
export function puedeVerificar(sesion: SesionBoletos, cooperativaId: string): boolean {
  if (sesion.rol === "admin") return true;
  return (
    (sesion.rol === "cooperativa" || sesion.rol === "oficinista") &&
    sesion.coopId === cooperativaId
  );
}

async function tieneAsignacionParaAbordar(
  sesion: SesionBoletos,
  viajeId: string,
  db: Prisma.TransactionClient = prisma
): Promise<boolean> {
  const [permiso] = await db.$queryRaw<{ autorizado: boolean }[]>`
    SELECT EXISTS (
      SELECT 1 FROM rutaec.viajes_chofer_autorizados
      WHERE viaje_id = ${viajeId}::uuid AND usuario_id = ${sesion.id}::uuid
        AND cooperativa_id = ${sesion.coopId}::uuid
    ) AS autorizado`;
  return permiso?.autorizado ?? false;
}

const boletoNoEncontrado = () => ({
  resultado: "NO_ENCONTRADO" as const,
  mensaje: MENSAJES.NO_ENCONTRADO,
});

const COLUMNAS_VERIFICACION = `b.id::text AS id, b.compra_id::text AS compra_id, b.codigo::text AS codigo, b.estado,
            c.cooperativa_id::text AS cooperativa_id, c.viaje_id::text AS viaje_id,
            v.estado AS viaje_estado, b.datos_emision,
            (SELECT e.creado_en FROM rutaec.eventos_salida e
              WHERE e.clave_deduplicacion = 'abordaje:' || b.id::text) AS abordado_en`;

// El código corto es el que se imprime en el boleto (sus 8 primeros caracteres). Solo sirve
// dentro de un viaje concreto y si identifica a un único boleto.
export function esCodigoCorto(valor: unknown): valor is string {
  return typeof valor === "string" && /^[0-9a-f]{8}$/i.test(valor.trim());
}

export async function buscarParaVerificar(
  contenido: unknown,
  viajeId?: string,
  db: Prisma.TransactionClient = prisma
): Promise<FilaVerificacion | null> {
  if (esCodigoCorto(contenido)) {
    if (!viajeId) throw new ErrorBoleto(400, "Elige el viaje antes de escribir el código del boleto.");
    const coincidencias = await db.$queryRawUnsafe<FilaVerificacion[]>(
      `SELECT ${COLUMNAS_VERIFICACION}
         FROM rutaec.boletos b
         JOIN rutaec.compras c ON c.id = b.compra_id
         JOIN rutaec.viajes v ON v.id = c.viaje_id
        WHERE c.viaje_id = $1::uuid AND b.codigo::text LIKE $2 || '%'
        LIMIT 2`,
      viajeId,
      contenido.trim().toLowerCase()
    );
    return coincidencias.length === 1 ? coincidencias[0] : null;
  }

  const token = extraerToken(contenido);
  if (!token) throw new ErrorBoleto(400, "El código QR no tiene un formato válido.");

  const filas = await db.$queryRawUnsafe<FilaVerificacion[]>(
    `SELECT ${COLUMNAS_VERIFICACION}
       FROM rutaec.boletos b
       JOIN rutaec.compras c ON c.id = b.compra_id
       JOIN rutaec.viajes v ON v.id = c.viaje_id
      WHERE b.qr_token = $1::uuid`,
    token
  );

  return filas[0] ?? null;
}

export function evaluarBoleto(
  fila: Omit<FilaVerificacion,'compra_id'>,
  viajeEsperado?: string,
  ahora: Date = new Date()
): ResultadoVerificacion {
  if (fila.estado !== "EMITIDO") return "ANULADO";
  if (viajeEsperado && viajeEsperado !== fila.viaje_id) return "VIAJE_INCORRECTO";
  if (fila.viaje_estado === "CANCELADO") return "VIAJE_CANCELADO";
  if (fila.abordado_en) return "YA_ABORDADO";

  const salida = new Date(fila.datos_emision.salida).getTime();
  const llegada = new Date(fila.datos_emision.llegada).getTime();
  const t = ahora.getTime();

  if (Number.isNaN(salida) || Number.isNaN(llegada)) return "FUERA_DE_HORARIO";
  if (t < salida - ANTES_DE_SALIDA_MS || t > llegada) return "FUERA_DE_HORARIO";

  return "VALIDO";
}

export async function verificarQr(
  contenido: unknown,
  sesion: SesionBoletos,
  viajeEsperado?: unknown
) {
  if (viajeEsperado !== undefined && !esUuid(viajeEsperado)) {
    throw new ErrorBoleto(400, "El identificador del viaje no es válido.");
  }

  if (sesion.rol === "chofer") {
    if (!esUuid(viajeEsperado)) throw new ErrorBoleto(400, "Elige el viaje que vas a abordar.");
    if (!await tieneAsignacionParaAbordar(sesion, viajeEsperado)) return boletoNoEncontrado();
    const fila = await buscarParaVerificar(contenido, viajeEsperado);
    if (!fila || fila.viaje_id !== viajeEsperado || fila.cooperativa_id !== sesion.coopId ||
        !await tieneAsignacionParaAbordar(sesion, viajeEsperado)) return boletoNoEncontrado();
    return respuesta(fila, evaluarBoleto(fila, viajeEsperado));
  }

  const fila = await buscarParaVerificar(contenido, viajeEsperado as string | undefined);

  // Quien no es personal autorizado no puede distinguir un boleto de otra cooperativa
  // de uno inexistente.
  if (!fila || !puedeVerificar(sesion, fila.cooperativa_id)) {
    return { resultado: "NO_ENCONTRADO" as const, mensaje: MENSAJES.NO_ENCONTRADO };
  }

  const resultado = evaluarBoleto(fila, viajeEsperado as string | undefined);
  return respuesta(fila, resultado);
}

function respuesta(fila: FilaVerificacion, resultado: ResultadoVerificacion) {
  const d = fila.datos_emision;

  return {
    resultado,
    mensaje: MENSAJES[resultado],
    boleto: {
      id: fila.id,
      codigo: fila.codigo.slice(0, 8).toUpperCase(),
      pasajero: `${d.pasajero.nombres ?? ""} ${d.pasajero.apellidos ?? ""}`.trim(),
      asiento: d.asiento.numero ?? null,
      origen: d.origen,
      destino: d.destino,
      salida: d.salida,
      viajeId: fila.viaje_id,
    },
  };
}

// Confirma el abordaje. El viaje es obligatorio: el personal solo abre boletos del viaje
// que eligió. La clave única de eventos_salida hace que dos escaneos simultáneos del mismo
// boleto registren un solo abordaje: el segundo recibe YA_ABORDADO.
export async function confirmarAbordaje(
  contenido: unknown,
  sesion: SesionBoletos,
  viajeId: unknown,
  reloj: () => Date = () => new Date()
) {
  if (!esUuid(viajeId)) throw new ErrorBoleto(400, "Elige el viaje que vas a abordar.");

  return prisma.$transaction(async tx=>{
  // Orden compatible con cancelación: viaje → compra → boleto. Las lecturas
  // posteriores al bloqueo ven anulaciones confirmadas mientras se esperaba.
  const [viaje]=await tx.$queryRaw<{cooperativa_id:string}[]>`SELECT cooperativa_id FROM rutaec.viajes WHERE id=${viajeId}::uuid FOR SHARE`;
  const esChofer = sesion.rol === "chofer";
  if (!viaje || !(esChofer
    ? sesion.coopId === viaje.cooperativa_id && await tieneAsignacionParaAbordar(sesion, viajeId, tx)
    : puedeVerificar(sesion, viaje.cooperativa_id))) return boletoNoEncontrado();
  const candidato=await buscarParaVerificar(contenido,viajeId,tx);
  if (!candidato || !(esChofer
    ? candidato.viaje_id === viajeId && candidato.cooperativa_id === sesion.coopId
    : puedeVerificar(sesion, candidato.cooperativa_id))) return boletoNoEncontrado();
  if(candidato.viaje_id!==viajeId) return respuesta(candidato,'VIAJE_INCORRECTO');
  await tx.$queryRaw`SELECT id FROM rutaec.compras WHERE id=${candidato.compra_id}::uuid AND viaje_id=${viajeId}::uuid FOR SHARE`;
  await tx.$queryRaw`SELECT id FROM rutaec.boletos WHERE id=${candidato.id}::uuid FOR UPDATE`;
  const fila = await buscarParaVerificar(contenido, viajeId,tx);
  if (!fila || !(esChofer
    ? fila.viaje_id === viajeId && fila.cooperativa_id === sesion.coopId && await tieneAsignacionParaAbordar(sesion, viajeId, tx)
    : puedeVerificar(sesion, fila.cooperativa_id))) return boletoNoEncontrado();

  const evaluado = evaluarBoleto(fila, viajeId,reloj());
  if (evaluado !== "VALIDO") return respuesta(fila, evaluado);

  const insertados = await tx.$executeRaw`
    INSERT INTO rutaec.eventos_salida
      (tipo, entidad_id, cooperativa_id, datos, clave_deduplicacion, estado, procesado_en)
    VALUES ('BOLETO_ABORDADO', ${fila.id}::uuid, ${fila.cooperativa_id}::uuid,
      ${JSON.stringify({ boleto_id: fila.id, viaje_id: fila.viaje_id, actor: sesion.id })}::jsonb,
      ${"abordaje:" + fila.id}, 'COMPLETADO', clock_timestamp())
    ON CONFLICT (clave_deduplicacion) DO NOTHING`;

  if (insertados === 0) return respuesta(fila, "YA_ABORDADO");

  return { ...respuesta(fila, "VALIDO"), mensaje: "Abordaje registrado.", abordado: true as const };
  },{isolationLevel:'ReadCommitted',timeout:15000});
}

// Viajes que el personal puede abordar ahora: de su cooperativa, publicados y dentro de la
// ventana de abordaje. El chofer solo ve sus asignaciones efectivas vigentes.
export async function viajesParaAbordar(sesion: SesionBoletos) {
  if (sesion.rol !== "admin" && sesion.rol !== "cooperativa" && sesion.rol !== "oficinista" && sesion.rol !== "chofer") {
    throw new ErrorBoleto(403, "No tienes permisos para abordar viajes.");
  }
  if (sesion.rol !== "admin" && !sesion.coopId) {
    throw new ErrorBoleto(403, "No tienes cooperativa asignada.");
  }
  const esAdmin = sesion.rol === "admin";
  const alcanceChofer = sesion.rol === "chofer" ? Prisma.sql`
    AND EXISTS (
      SELECT 1 FROM rutaec.viajes_chofer_autorizados va
      WHERE va.viaje_id = v.id AND va.usuario_id = ${sesion.id}::uuid
        AND va.cooperativa_id = v.cooperativa_id
    )` : Prisma.empty;

  return prisma.$queryRaw<
    { viaje_id: string; salida: Date; llegada: Date; origen: string; destino: string; placa: string | null; abordados: number; emitidos: number }[]
  >`
    SELECT v.id::text AS viaje_id, a.inicio AS salida,
           (SELECT max(p.llegada) FROM rutaec.paradas_viaje p WHERE p.viaje_id = v.id) AS llegada,
           (SELECT p.nombre_snapshot FROM rutaec.paradas_viaje p WHERE p.viaje_id = v.id ORDER BY p.orden LIMIT 1) AS origen,
           (SELECT p.nombre_snapshot FROM rutaec.paradas_viaje p WHERE p.viaje_id = v.id ORDER BY p.orden DESC LIMIT 1) AS destino,
           (SELECT b.placa FROM rutaec.buses b WHERE b.id = a.bus_id) AS placa,
           (SELECT count(*)::int FROM rutaec.boletos bo JOIN rutaec.compras c ON c.id = bo.compra_id
             WHERE c.viaje_id = v.id AND bo.estado = 'EMITIDO'
               AND EXISTS (SELECT 1 FROM rutaec.eventos_salida e WHERE e.clave_deduplicacion = 'abordaje:' || bo.id::text)) AS abordados,
           (SELECT count(*)::int FROM rutaec.boletos bo JOIN rutaec.compras c ON c.id = bo.compra_id
             WHERE c.viaje_id = v.id AND bo.estado = 'EMITIDO') AS emitidos
      FROM rutaec.viajes v
      JOIN rutaec.agenda_bus a ON a.id = v.agenda_id
     WHERE v.estado = 'PUBLICADO'
       AND (${esAdmin} OR v.cooperativa_id = ${sesion.coopId}::uuid)
       ${alcanceChofer}
       AND clock_timestamp() >= a.inicio - interval '3 hours'
       AND clock_timestamp() <= (SELECT max(p.llegada) FROM rutaec.paradas_viaje p WHERE p.viaje_id = v.id)
     ORDER BY a.inicio
     LIMIT 50`;
}
