import { prisma } from '../../lib/prisma.js';
import { ErrorRutas, validarEntrada, validarReglasParadas, type ActorRutas } from './rutas.service.js';
import { validarFrecuencia } from '../horarios/horarios.validacion.js';
import { verificarReferencias } from '../horarios/horarios.service.js';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Guarda el recorrido y una frecuencia juntos, conservando las rutas utilizadas. */
export async function guardarServicioOperativo(cuerpo: unknown, actor: ActorRutas, frecuenciaId?: string) {
  if (actor.rol !== 'cooperativa' || !actor.coopId) {
    throw new ErrorRutas(403, 'Solo el gerente puede gestionar los servicios de su cooperativa');
  }
  if (!cuerpo || typeof cuerpo !== 'object') throw new ErrorRutas(400, 'El cuerpo es obligatorio');
  const entrada = cuerpo as Record<string, unknown>;
  const rutaId = entrada.ruta_id;
  if ((rutaId !== undefined && (typeof rutaId !== 'string' || !UUID.test(rutaId))) ||
      (frecuenciaId !== undefined && !UUID.test(frecuenciaId))) {
    throw new ErrorRutas(400, 'Identificador de ruta o frecuencia inválido');
  }
  const recorrido = validarEntrada({ ...(entrada.ruta as object), cooperativa_id: actor.coopId });
  // La validación completa se hace antes de escribir. Para una ruta nueva se sustituye este ID dentro de la transacción.
  let frecuencia;
  try {
    frecuencia = validarFrecuencia({ ...(entrada.frecuencia as object), ruta_id: rutaId ?? actor.coopId });
  } catch (error) {
    throw new ErrorRutas(400, (error as Error).message);
  }
  const datosFrecuencia = frecuencia;
  const cooperativaId = actor.coopId;
  try {
    return await prisma.$transaction(async (tx) => {
      if (frecuenciaId) {
        const actual = await tx.frecuencias.findUnique({ where: { id: frecuenciaId } });
        if (!actual) throw new ErrorRutas(404, 'La frecuencia no existe');
        if (actual.cooperativa_id !== cooperativaId) throw new ErrorRutas(403, 'La frecuencia pertenece a otra cooperativa');
        // Cambiar el recorrido de una frecuencia puede invalidar viajes y tarifas anteriores.
        if (actual.ruta_id !== rutaId) throw new ErrorRutas(409, 'Conserva la ruta de esta frecuencia. Crea una nueva para otro recorrido.');
      }
      await validarReglasParadas(recorrido.paradas, tx);
      let idRuta: string;
      if (typeof rutaId === 'string') {
        const actual = await tx.rutas.findUnique({ where: { id: rutaId }, include: { paradas_ruta: { orderBy: { orden: 'asc' } } } });
        if (!actual) throw new ErrorRutas(404, 'La ruta no existe');
        if (actual.cooperativa_id !== cooperativaId) throw new ErrorRutas(403, 'La ruta pertenece a otra cooperativa');
        const iguales = actual.paradas_ruta.length === recorrido.paradas.length && actual.paradas_ruta.every((p, i) => {
          const otra = recorrido.paradas[i]!;
          return p.terminal_id === otra.terminal_id && p.minutos_desde_origen === otra.minutos_desde_origen &&
            p.permite_subida === otra.permite_subida && p.permite_bajada === otra.permite_bajada;
        });
        if (!iguales) {
          if (await tx.frecuencias.count({ where: { ruta_id: rutaId } })) {
            throw new ErrorRutas(409, 'Este recorrido ya tiene frecuencias. Crea un recorrido nuevo para cambiar sus paradas y conservar el histórico.');
          }
          await tx.paradas_ruta.deleteMany({ where: { ruta_id: rutaId } });
          await tx.paradas_ruta.createMany({ data: recorrido.paradas.map((p, i) => ({ ...p, ruta_id: rutaId, orden: i + 1 })) });
        }
        await tx.rutas.update({ where: { id: rutaId }, data: { nombre: recorrido.nombre } });
        idRuta = rutaId;
      } else {
        const nueva = await tx.rutas.create({ data: {
          cooperativa_id: cooperativaId, nombre: recorrido.nombre, version: 1,
          paradas_ruta: { create: recorrido.paradas.map((p, i) => ({ ...p, orden: i + 1 })) },
        } });
        idRuta = nueva.id;
      }
      await verificarReferencias(cooperativaId, idRuta, datosFrecuencia.resolucion_id, tx);
      const datos = {
        codigo: datosFrecuencia.codigo, ruta_id: idRuta, resolucion_id: datosFrecuencia.resolucion_id,
        hora_salida: new Date(`1970-01-01T${datosFrecuencia.hora_salida}:00.000Z`),
        ...(datosFrecuencia.activa !== undefined ? { activa: datosFrecuencia.activa } : {}),
      };
      const guardada = frecuenciaId
        ? await tx.frecuencias.update({ where: { id: frecuenciaId }, data: datos })
        : await tx.frecuencias.create({ data: { ...datos, cooperativa_id: cooperativaId } });
      if (frecuenciaId) await tx.dias_frecuencia.deleteMany({ where: { frecuencia_id: frecuenciaId } });
      await tx.dias_frecuencia.createMany({ data: datosFrecuencia.dias.map(dia_iso => ({ frecuencia_id: guardada.id, dia_iso })) });
      return { ruta_id: idRuta, frecuencia_id: guardada.id };
    }, { isolationLevel: 'Serializable' });
  } catch (error) {
    if (error && typeof error === 'object' && 'code' in error) {
      if (error.code === 'P2002') throw new ErrorRutas(409, 'Ya existe el nombre de ruta o el código de frecuencia en tu cooperativa');
      if (error.code === 'P2034') throw new ErrorRutas(409, 'Otro usuario modificó el recorrido. Actualiza y vuelve a intentarlo.');
    }
    throw error;
  }
}
