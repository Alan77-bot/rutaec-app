import { Prisma } from '../../generated/prisma/client.js';
import { prisma } from '../../lib/prisma.js';
import { ErrorHorarios } from './horarios.service.js';
import { rangoMatriz } from './matriz.service.js';
import { instanteEnZona } from './horarios.programacion.js';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export function validarIdChofer(id: unknown): asserts id is string {
  if (typeof id !== 'string' || !UUID.test(id)) throw new ErrorHorarios(400, 'Identificador inválido.');
}
type Tx = Prisma.TransactionClient;
interface Viaje { id: string; bus_id: string; estado: string; inicio: Date; fin: Date }
interface Personal { id: string; usuario_id: string; nombres: string; apellidos: string }

async function viajePropio(tx: Tx, coop: string, id: string, bloquear = false): Promise<Viaje> {
  validarIdChofer(id);
  const [viaje] = await tx.$queryRaw<Viaje[]>`
    SELECT v.id,v.bus_id,v.estado,g.inicio,g.fin FROM rutaec.viajes v
    JOIN rutaec.agenda_bus g ON g.id=v.agenda_id
    WHERE v.id=${id}::uuid AND v.cooperativa_id=${coop}::uuid`;
  if (!viaje) throw new ErrorHorarios(404, 'El viaje no existe en tu cooperativa.');
  if (!bloquear) return viaje;
  // Mismo orden que el personal general y la publicación: bus antes de personas.
  await tx.$queryRaw`SELECT id FROM rutaec.buses WHERE id=${viaje.bus_id}::uuid AND cooperativa_id=${coop}::uuid FOR UPDATE`;
  const [actual] = await tx.$queryRaw<Viaje[]>`
    SELECT v.id,v.bus_id,v.estado,g.inicio,g.fin FROM rutaec.viajes v
    JOIN rutaec.agenda_bus g ON g.id=v.agenda_id
    WHERE v.id=${id}::uuid AND v.cooperativa_id=${coop}::uuid FOR UPDATE OF v`;
  if (!actual || actual.bus_id !== viaje.bus_id) throw new ErrorHorarios(409, 'El viaje cambió. Recarga sus datos.');
  return actual;
}
async function candidatos(tx: Tx, coop: string, bus: string): Promise<Personal[]> {
  return tx.$queryRaw<Personal[]>`
    SELECT p.id,p.usuario_id,u.nombres,u.apellidos FROM rutaec.personal_bus_asignaciones p
    JOIN rutaec.usuarios u ON u.id=p.usuario_id AND u.activo AND u.correo_verificado_en IS NOT NULL
    JOIN rutaec.miembros_cooperativa m ON m.usuario_id=p.usuario_id AND m.cooperativa_id=p.cooperativa_id AND m.activo AND m.rol='CHOFER'
    WHERE p.cooperativa_id=${coop}::uuid AND p.bus_id=${bus}::uuid AND p.puesto='CHOFER' AND p.retirado_en IS NULL
    ORDER BY u.apellidos,u.nombres,p.id`;
}
export async function gestionChoferViaje(coop: string, id: string) {
  return prisma.$transaction(async tx => {
    const viaje = await viajePropio(tx, coop, id);
    const historial = await tx.$queryRaw<{ id: string; usuario_id: string; nombres: string; apellidos: string; asignado_en: Date; vence_en: Date; retirado_en: Date | null; autorizado: boolean }[]>`
      SELECT a.id,a.usuario_id,u.nombres,u.apellidos,a.asignado_en,a.vence_en,a.retirado_en,
        EXISTS(SELECT 1 FROM rutaec.viajes_chofer_autorizados x WHERE x.asignacion_id=a.id) AS autorizado
      FROM rutaec.viajes_chofer_asignaciones a JOIN rutaec.usuarios u ON u.id=a.usuario_id
      WHERE a.viaje_id=${id}::uuid AND a.cooperativa_id=${coop}::uuid ORDER BY a.asignado_en DESC,a.id`;
    return { viaje, historial, candidatos: await candidatos(tx, coop, viaje.bus_id), asignacion_actual_id: historial.find(a => !a.retirado_en)?.id ?? null };
  }, { isolationLevel: 'RepeatableRead' });
}
export async function cambiarChoferViaje(coop: string, actor: string, id: string, cuerpo: Record<string, unknown>) {
  const usuario = cuerpo.usuario_id;
  if (usuario !== null) validarIdChofer(usuario);
  if (cuerpo.asignacion_actual_id !== null) validarIdChofer(cuerpo.asignacion_actual_id);
  await prisma.$transaction(async tx => {
    const viaje = await viajePropio(tx, coop, id, true);
    const [actual] = await tx.$queryRaw<{ id: string; usuario_id: string; personal_bus_id: string }[]>`
      SELECT id,usuario_id,personal_bus_id FROM rutaec.viajes_chofer_asignaciones
      WHERE viaje_id=${id}::uuid AND cooperativa_id=${coop}::uuid AND retirado_en IS NULL FOR UPDATE`;
    if ((actual?.id ?? null) !== cuerpo.asignacion_actual_id) throw new ErrorHorarios(409, 'Otra sesión cambió el chofer. Recarga antes de guardar.');
    let persona: Personal | undefined;
    if (usuario !== null) {
      if (!['PUBLICADO', 'CERRADO'].includes(viaje.estado) || viaje.fin <= new Date()) throw new ErrorHorarios(409, 'Solo puedes asignar un viaje publicado que no haya terminado.');
      await tx.$queryRaw`SELECT u.id FROM rutaec.usuarios u JOIN rutaec.miembros_cooperativa m ON m.usuario_id=u.id WHERE u.id=${usuario}::uuid AND m.cooperativa_id=${coop}::uuid FOR SHARE OF u,m`;
      persona = (await candidatos(tx, coop, viaje.bus_id)).find(p => p.usuario_id === usuario);
      if (!persona) throw new ErrorHorarios(400, 'Selecciona un chofer activo y verificado que pertenezca a este bus.');
      if (actual?.usuario_id === usuario && actual.personal_bus_id === persona.id) return;
    }
    if (actual) await tx.$executeRaw`UPDATE rutaec.viajes_chofer_asignaciones SET retirado_en=clock_timestamp(),retirado_por=${actor}::uuid WHERE id=${actual.id}::uuid`;
    if (persona) await tx.$executeRaw`
      INSERT INTO rutaec.viajes_chofer_asignaciones(cooperativa_id,viaje_id,usuario_id,personal_bus_id,asignado_por,vence_en)
      VALUES(${coop}::uuid,${id}::uuid,${persona.usuario_id}::uuid,${persona.id}::uuid,${actor}::uuid,${viaje.fin}::timestamptz)`;
  });
  return gestionChoferViaje(coop, id);
}

// La publicación conserva una asignación efectiva únicamente cuando hay un chofer
// elegible inequívoco. Los viajes antiguos no se conceden al reemplazo del bus.
export async function asignarChoferAlPublicar(tx: Tx, coop: string, actor: string, viaje: string, bus: string, fin: Date) {
  const personas = await candidatos(tx, coop, bus);
  if (personas.length !== 1) return;
  const persona = personas[0]!;
  await tx.$queryRaw`SELECT u.id FROM rutaec.usuarios u JOIN rutaec.miembros_cooperativa m ON m.usuario_id=u.id WHERE u.id=${persona.usuario_id}::uuid AND m.cooperativa_id=${coop}::uuid FOR SHARE OF u,m`;
  if (!(await candidatos(tx, coop, bus)).some(p => p.id === persona.id)) throw new ErrorHorarios(409, 'El chofer cambió durante la publicación. Revisa la programación.');
  await tx.$executeRaw`
    INSERT INTO rutaec.viajes_chofer_asignaciones(cooperativa_id,viaje_id,usuario_id,personal_bus_id,asignado_por,vence_en)
    VALUES(${coop}::uuid,${viaje}::uuid,${persona.usuario_id}::uuid,${persona.id}::uuid,${actor}::uuid,${fin}::timestamptz)`;
}

interface ViajeChofer { id: string; ruta: string; frecuencia: string; numero_unidad: string; placa: string; inicio: Date; fin: Date; estado: string }
async function viajesAutorizados(coop: string, usuario: string, filtro: Prisma.Sql) {
  return prisma.$queryRaw<ViajeChofer[]>`
    SELECT a.viaje_id AS id,r.nombre AS ruta,f.codigo AS frecuencia,b.numero_unidad,b.placa,a.inicio,a.fin,a.estado
    FROM rutaec.viajes_chofer_autorizados a JOIN rutaec.buses b ON b.id=a.bus_id
    JOIN rutaec.rutas r ON r.id=a.ruta_id JOIN rutaec.frecuencias f ON f.id=a.frecuencia_id
    WHERE a.cooperativa_id=${coop}::uuid AND a.usuario_id=${usuario}::uuid ${filtro}
    ORDER BY a.inicio,a.viaje_id`;
}
export async function listarViajesChofer(coop: string, usuario: string, desde: string, hasta: string) {
  rangoMatriz(desde, hasta);
  const inicio = instanteEnZona(desde, '00:00', 'America/Guayaquil');
  const fin = new Date(+instanteEnZona(hasta, '00:00', 'America/Guayaquil') + 86400000);
  return viajesAutorizados(coop, usuario, Prisma.sql`AND a.inicio<${fin}::timestamptz AND a.fin>${inicio}::timestamptz`);
}
export async function consultarViajeChofer(coop: string, usuario: string, id: string) {
  validarIdChofer(id);
  const [viaje] = await viajesAutorizados(coop, usuario, Prisma.sql`AND a.viaje_id=${id}::uuid`);
  if (!viaje) throw new ErrorHorarios(404, 'Viaje no disponible entre tus asignaciones vigentes.');
  // Revalida en la misma consulta que devuelve las paradas, también ante un retiro
  // entre las dos lecturas. No se consultan compras ni documentos de pasajeros.
  const paradas = await prisma.$queryRaw<{ orden: number; nombre: string; llegada: Date | null; salida: Date | null }[]>`
    SELECT p.orden,p.nombre_snapshot AS nombre,p.llegada,p.salida FROM rutaec.paradas_viaje p
    JOIN rutaec.viajes_chofer_autorizados a ON a.viaje_id=p.viaje_id
    WHERE a.viaje_id=${id}::uuid AND a.cooperativa_id=${coop}::uuid AND a.usuario_id=${usuario}::uuid ORDER BY p.orden`;
  if (!paradas.length) throw new ErrorHorarios(404, 'Viaje no disponible entre tus asignaciones vigentes.');
  return { ...viaje, paradas };
}
