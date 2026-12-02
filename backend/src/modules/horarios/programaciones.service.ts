import { Prisma } from '../../generated/prisma/client.js';
import { prisma } from '../../lib/prisma.js';
import { ErrorHorarios } from './horarios.service.js';
import { proponerRotacion } from './rotacion.service.js';
import { fechaUtc, horariosParadas } from './horarios.programacion.js';
import { tarifasParaPublicar } from './tarifas.service.js';
import { asignarChoferAlPublicar } from './chofer-viajes.service.js';

type Propuesta=Awaited<ReturnType<typeof proponerRotacion>>;
interface Guardada {id:string;cooperativa_id:string;grupo_id:string;desde:Date;hasta:Date;estado:string;version:number;clave_guardado:string;clave_publicacion:string|null;entrada:Record<string,unknown>;propuesta:Propuesta;actualizado_en:Date}
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
function validarId(id:unknown):asserts id is string {if(typeof id!=='string'||!uuid.test(id)) throw new ErrorHorarios(400,'Identificador inválido');}
function versionEsperada(valor:unknown):asserts valor is number {if(!Number.isInteger(valor)||Number(valor)<1) throw new ErrorHorarios(400,'Indica la versión del borrador');}
async function obtener(tx:Prisma.TransactionClient,coop:string,id:string,bloquear=false) {
  validarId(id);
  const filas=bloquear?await tx.$queryRaw<Guardada[]>`SELECT * FROM rutaec.programaciones WHERE id=${id}::uuid AND cooperativa_id=${coop}::uuid FOR UPDATE`:
    await tx.$queryRaw<Guardada[]>`SELECT * FROM rutaec.programaciones WHERE id=${id}::uuid AND cooperativa_id=${coop}::uuid`;
  if(!filas[0]) throw new ErrorHorarios(404,'La programación no existe en tu cooperativa');
  return filas[0];
}
async function respuesta(tx:Prisma.TransactionClient,p:Guardada) {
  const viajes=await tx.$queryRaw<{fecha:Date;posicion:number;viaje_id:string}[]>`SELECT fecha,posicion,viaje_id FROM rutaec.programacion_viajes WHERE programacion_id=${p.id}::uuid AND cooperativa_id=${p.cooperativa_id}::uuid ORDER BY fecha,posicion`;
  return {...p,viajes};
}
export async function listarProgramaciones(coop:string,grupo:string) {
  validarId(grupo);
  return prisma.$queryRaw`SELECT p.id,p.desde,p.hasta,p.estado,p.version,p.actualizado_en FROM rutaec.programaciones p WHERE p.cooperativa_id=${coop}::uuid AND p.grupo_id=${grupo}::uuid ORDER BY p.actualizado_en DESC LIMIT 100`;
}
export async function consultarProgramacion(coop:string,id:string) {return prisma.$transaction(async tx=>respuesta(tx,await obtener(tx,coop,id)),{isolationLevel:'RepeatableRead'});}

function cuerpoEntrada(valor:unknown) {
  if(!valor||typeof valor!=='object'||Array.isArray(valor)) throw new ErrorHorarios(400,'Completa la entrada de programación');
  const b=valor as Record<string,unknown>;
  // Lista explícita: no se persisten campos del cliente que el motor no utiliza.
  return {grupo_id:b.grupo_id,desde:b.desde,hasta:b.hasta,bus_ids:b.bus_ids,frecuencia_ids:b.frecuencia_ids,minutos_cierre:b.minutos_cierre,version:b.version,sustituciones:b.sustituciones??[]};
}
export async function guardarProgramacion(coop:string,usuario:string,cuerpo:Record<string,unknown>,id?:string) {
  validarId(cuerpo.clave_guardado);
  if(id) versionEsperada(cuerpo.version);
  const entrada=cuerpoEntrada(cuerpo.entrada);
  if(typeof entrada.version!=='string'||!/^[a-f0-9]{64}$/.test(entrada.version)) throw new ErrorHorarios(400,'Calcula y revisa la propuesta antes de guardarla');
  return prisma.$transaction(async tx=>{
    // Serializa guardados/publicaciones por cooperativa; las ediciones usan versión.
    await tx.$queryRaw`SELECT id FROM rutaec.cooperativas WHERE id=${coop}::uuid FOR UPDATE`;
    let actual:Guardada|undefined;
    if(id) {
      actual=await obtener(tx,coop,id,true);
      if(actual.estado!=='BORRADOR') throw new ErrorHorarios(409,'La programación publicada es de solo lectura');
      if(actual.version!==cuerpo.version) throw new ErrorHorarios(409,'Otra sesión modificó el borrador. Recupéralo antes de guardar.');
    } else {
      const previas=await tx.$queryRaw<Guardada[]>`SELECT * FROM rutaec.programaciones WHERE cooperativa_id=${coop}::uuid AND clave_guardado=${cuerpo.clave_guardado as string}::uuid`;
      if(previas[0]) {
        if(JSON.stringify(cuerpoEntrada(previas[0].entrada))!==JSON.stringify(entrada)) throw new ErrorHorarios(409,'La clave de guardado ya se utilizó con otros datos. Recupera el borrador existente.');
        return respuesta(tx,previas[0]);
      }
    }
    const propuesta=await proponerRotacion(coop,entrada,tx);
    if(actual&&(entrada.grupo_id!==actual.grupo_id||entrada.desde!==actual.desde.toISOString().slice(0,10)||entrada.hasta!==actual.hasta.toISOString().slice(0,10))) throw new ErrorHorarios(400,'Para otro grupo o rango crea una programación nueva');
    const entradaGuardada={...entrada,version:propuesta.version};
    let filas:Guardada[];
    if(actual) filas=await tx.$queryRaw<Guardada[]>`UPDATE rutaec.programaciones SET entrada=${JSON.stringify(entradaGuardada)}::jsonb,propuesta=${JSON.stringify(propuesta)}::jsonb,version=version+1,actualizado_por=${usuario}::uuid,actualizado_en=clock_timestamp() WHERE id=${actual.id}::uuid AND cooperativa_id=${coop}::uuid RETURNING *`;
    else filas=await tx.$queryRaw<Guardada[]>`INSERT INTO rutaec.programaciones(cooperativa_id,grupo_id,desde,hasta,clave_guardado,entrada,propuesta,creado_por,actualizado_por) VALUES (${coop}::uuid,${entrada.grupo_id as string}::uuid,${entrada.desde as string}::date,${entrada.hasta as string}::date,${cuerpo.clave_guardado as string}::uuid,${JSON.stringify(entradaGuardada)}::jsonb,${JSON.stringify(propuesta)}::jsonb,${usuario}::uuid,${usuario}::uuid) RETURNING *`;
    return respuesta(tx,filas[0]!);
  },{timeout:30000});
}

async function publicarCelda(tx:Prisma.TransactionClient,coop:string,usuario:string,grupo:string,c:Propuesta['celdas'][number],cierreMinutos:number) {
  const f=await tx.frecuencias.findFirst({where:{id:c.frecuencia_id!,cooperativa_id:coop},include:{rutas:{include:{paradas_ruta:{orderBy:{orden:'asc'},include:{terminales:{select:{nombre:true}}}}}}}});
  const bus=await tx.buses.findFirst({where:{id:c.bus_id,cooperativa_id:coop,grupo_id:grupo},include:{asientos_bus:{where:{activo:true}}}});
  if(!f||!bus||!c.salida||!c.llegada) throw new ErrorHorarios(409,'La celda ya no es válida');
  const inicio=new Date(c.salida),fin=new Date(c.llegada),dia=fechaUtc(c.fecha);
  const tarifas=await tarifasParaPublicar(tx,f.id,coop,bus.asientos_bus.map(a=>a.categoria),f.rutas.paradas_ruta);
  const hoja=await tx.hojas_ruta.upsert({where:{grupo_id_fecha:{grupo_id:grupo,fecha:dia}},create:{cooperativa_id:coop,grupo_id:grupo,fecha:dia,estado:'PUBLICADA',creado_por:usuario},update:{}});
  if(hoja.estado!=='PUBLICADA') throw new ErrorHorarios(409,'La hoja de ruta existente no está publicada');
  const [agenda]=await tx.$queryRaw<{id:string}[]>`INSERT INTO rutaec.agenda_bus(cooperativa_id,bus_id,tipo,inicio,fin) VALUES(${coop}::uuid,${bus.id}::uuid,'VIAJE',${inicio}::timestamptz,${fin}::timestamptz) RETURNING id`;
  const viaje=await tx.viajes.create({data:{cooperativa_id:coop,hoja_ruta_id:hoja.id,frecuencia_id:f.id,ruta_id:f.ruta_id,bus_id:bus.id,agenda_id:agenda!.id,estado:'BORRADOR',cierre_ventas:new Date(+inicio-cierreMinutos*60000)}});
  const horarios=horariosParadas(inicio,f.rutas.paradas_ruta);
  await tx.paradas_viaje.createMany({data:f.rutas.paradas_ruta.map((p,i)=>({viaje_id:viaje.id,orden:p.orden,terminal_id:p.terminal_id,nombre_snapshot:p.terminales.nombre,llegada:horarios[i]!.llegada,salida:horarios[i]!.salida,permite_subida:p.permite_subida,permite_bajada:p.permite_bajada}))});
  await tx.asientos_viaje.createMany({data:bus.asientos_bus.map(a=>({viaje_id:viaje.id,numero:a.numero,piso:a.piso,fila:a.fila,columna:a.columna,categoria:a.categoria,accesible:a.accesible,preferencial:a.preferencial}))});
  await tx.tarifas_viaje.createMany({data:tarifas.map(t=>({...t,viaje_id:viaje.id,vigente_desde:dia}))});
  await tx.viajes.update({where:{id:viaje.id},data:{estado:'PUBLICADO'}});
  await asignarChoferAlPublicar(tx,coop,usuario,viaje.id,bus.id,fin);
  return viaje.id;
}
export async function publicarProgramacion(coop:string,usuario:string,id:string,cuerpo:Record<string,unknown>) {
  validarId(cuerpo.clave_publicacion);versionEsperada(cuerpo.version);
  try { return await prisma.$transaction(async tx=>{
    await tx.$queryRaw`SELECT id FROM rutaec.cooperativas WHERE id=${coop}::uuid FOR UPDATE`;
    const p=await obtener(tx,coop,id,true);
    // Un reintento de la misma programación jamás crea nuevos viajes.
    if(p.estado==='PUBLICADA') return respuesta(tx,p);
    if(p.version!==cuerpo.version) throw new ErrorHorarios(409,'El borrador cambió. Recupéralo y revisa su versión.');
    await tx.$queryRaw`SELECT id FROM rutaec.grupos_buses WHERE id=${p.grupo_id}::uuid AND cooperativa_id=${coop}::uuid FOR UPDATE`;
    await tx.$queryRaw`SELECT id FROM rutaec.buses WHERE cooperativa_id=${coop}::uuid AND grupo_id=${p.grupo_id}::uuid ORDER BY id FOR UPDATE`;
    const frecuencias=p.entrada.frecuencia_ids as string[];
    await tx.$queryRaw`SELECT id FROM rutaec.frecuencias WHERE cooperativa_id=${coop}::uuid AND id=ANY(${frecuencias}::uuid[]) ORDER BY id FOR UPDATE`;
    await tx.$queryRaw`SELECT r.id FROM rutaec.rutas r JOIN rutaec.frecuencias f ON f.ruta_id=r.id WHERE f.id=ANY(${frecuencias}::uuid[]) AND f.cooperativa_id=${coop}::uuid ORDER BY r.id FOR UPDATE OF r`;
    await tx.$queryRaw`SELECT r.id FROM rutaec.resoluciones r JOIN rutaec.frecuencias f ON f.resolucion_id=r.id WHERE f.id=ANY(${frecuencias}::uuid[]) AND f.cooperativa_id=${coop}::uuid ORDER BY r.id FOR SHARE OF r`;
    await tx.$queryRaw`SELECT gf.frecuencia_id FROM rutaec.grupos_frecuencias gf WHERE gf.grupo_id=${p.grupo_id}::uuid AND gf.cooperativa_id=${coop}::uuid FOR SHARE`;
    await tx.$queryRaw`SELECT p.ruta_id FROM rutaec.paradas_ruta p JOIN rutaec.frecuencias f ON f.ruta_id=p.ruta_id WHERE f.id=ANY(${frecuencias}::uuid[]) AND f.cooperativa_id=${coop}::uuid FOR SHARE OF p`;
    await tx.$queryRaw`SELECT d.frecuencia_id FROM rutaec.dias_frecuencia d WHERE d.frecuencia_id=ANY(${frecuencias}::uuid[]) FOR SHARE`;
    await tx.$queryRaw`SELECT a.id FROM rutaec.asientos_bus a JOIN rutaec.buses b ON b.id=a.bus_id WHERE b.grupo_id=${p.grupo_id}::uuid AND b.cooperativa_id=${coop}::uuid FOR SHARE OF a`;
    await tx.$queryRaw`SELECT frecuencia_id FROM rutaec.tarifas_frecuencia WHERE frecuencia_id=ANY(${frecuencias}::uuid[]) AND cooperativa_id=${coop}::uuid FOR SHARE`;
    await tx.$queryRaw`SELECT codigo FROM rutaec.categorias_asiento WHERE cooperativa_id=${coop}::uuid FOR SHARE`;
    const propuesta=await proponerRotacion(coop,p.entrada,tx);
    if(propuesta.conflictos) throw new ErrorHorarios(409,`No se publicó ningún viaje: la programación tiene ${propuesta.conflictos} conflictos. Recalcula y guarda el borrador.`);
    const operativas=propuesta.celdas.filter(c=>c.estado==='PROPUESTO');
    if(!operativas.length) throw new ErrorHorarios(409,'No hay salidas operativas para publicar');
    for(const c of operativas) {
      const viajeId=await publicarCelda(tx,coop,usuario,p.grupo_id,c,Number(p.entrada.minutos_cierre));
      await tx.$executeRaw`INSERT INTO rutaec.programacion_viajes(programacion_id,cooperativa_id,fecha,posicion,viaje_id) VALUES(${p.id}::uuid,${coop}::uuid,${c.fecha}::date,${c.posicion},${viajeId}::uuid)`;
    }
    if(operativas.some(c=>+new Date(c.salida!)-Number(p.entrada.minutos_cierre)*60000<=Date.now())) throw new ErrorHorarios(409,'El cierre de ventas pasó durante la publicación. No se publicó ningún viaje.');
    const resumen={...propuesta,publicados:operativas.length};
    const [publicada]=await tx.$queryRaw<Guardada[]>`UPDATE rutaec.programaciones SET estado='PUBLICADA',propuesta=${JSON.stringify(resumen)}::jsonb,clave_publicacion=${cuerpo.clave_publicacion as string}::uuid,publicado_en=clock_timestamp(),actualizado_en=clock_timestamp(),actualizado_por=${usuario}::uuid,version=version+1 WHERE id=${p.id}::uuid AND cooperativa_id=${coop}::uuid RETURNING *`;
    return respuesta(tx,publicada!);
  // Lecturas nuevas después de adquirir bloqueos; no conserva un snapshot anterior a la espera.
  },{isolationLevel:'ReadCommitted',timeout:120000,maxWait:10000});
  } catch(e) {
    const error=e as {code?:string;meta?:{code?:string}};
    if(error.code==='P2034'||error.meta?.code==='40001'||error.meta?.code==='40P01') {
      // Otro finalizador pudo completar mientras este esperaba el bloqueo.
      const actual=await consultarProgramacion(coop,id);
      if(actual.estado==='PUBLICADA') return actual;
      throw new ErrorHorarios(409,'Cambió la programación o disponibilidad durante la publicación. No se creó ningún viaje de este intento; recupera y revisa el borrador.');
    }
    throw e;
  }
}
