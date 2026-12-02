import { prisma } from '../../lib/prisma.js';
import { ErrorHorarios } from './horarios.service.js';
import { instanteEnZona } from './horarios.programacion.js';
const ZONA='America/Guayaquil';
const formatoFecha=new Intl.DateTimeFormat('en-CA',{timeZone:ZONA});
const formatoHora=new Intl.DateTimeFormat('en-GB',{timeZone:ZONA,hour:'2-digit',minute:'2-digit',hourCycle:'h23'});
const fechaLocal=(d:Date)=>formatoFecha.format(d);
const horaLocal=(d:Date)=>formatoHora.format(d);
function llegada(salida:Date,fin:Date) {
  const dias=Math.round((Date.parse(fechaLocal(fin)+'T00:00:00Z')-Date.parse(fechaLocal(salida)+'T00:00:00Z'))/86400000);
  return horaLocal(fin)+(dias>0?` (+${dias} ${dias===1?'día':'días'})`:'');
}
export function rangoMatriz(desde:string,hasta:string) {
  for(const valor of [desde,hasta]) if(!/^\d{4}-\d{2}-\d{2}$/.test(valor)||!Number.isFinite(Date.parse(valor+'T00:00:00Z'))||new Date(valor+'T00:00:00Z').toISOString().slice(0,10)!==valor) throw new ErrorHorarios(400,'Selecciona fechas válidas');
  const cantidad=(Date.parse(hasta+'T00:00:00Z')-Date.parse(desde+'T00:00:00Z'))/86400000+1;
  if(cantidad<1||cantidad>31) throw new ErrorHorarios(400,'Selecciona un rango de 1 a 31 días');
  return Array.from({length:cantidad},(_,i)=>new Date(Date.parse(desde+'T12:00:00Z')+i*86400000).toISOString().slice(0,10));
}
interface Asignacion {bus_id:string;unidad:string;placa:string;estado:string;detalle:string;viaje_id?:string;agenda_id?:string;inicio?:string;fin?:string;motivo?:string|null;salida?:string;llegada?:string;continua?:boolean}
interface FilaMatriz {id:string;tipo:string;nombre:string;codigo?:string;ruta?:string;resolucion?:string;salida?:string;llegada?:string;dias?:number[];autorizada?:boolean;activa?:boolean;celdas:Record<string,Asignacion[]>}
export async function consultarMatriz(coop:string,grupoId:string,desde:string,hasta:string) {
  const fechas=rangoMatriz(desde,hasta);
  const inicio=instanteEnZona(desde,'00:00',ZONA), fin=new Date(instanteEnZona(hasta,'00:00',ZONA).getTime()+86400000);
  const grupo=await prisma.grupos_buses.findFirst({where:{id:grupoId,cooperativa_id:coop},include:{grupos_frecuencias:{include:{frecuencias:{include:{dias_frecuencia:true,resoluciones:{select:{numero:true}},rutas:{include:{paradas_ruta:{orderBy:{orden:'asc'}}}}}}}}}});
  if(!grupo) throw new ErrorHorarios(404,'El grupo no existe en tu cooperativa');
  const [buses,viajes,agenda]=await Promise.all([
    prisma.buses.findMany({where:{grupo_id:grupoId,cooperativa_id:coop},select:{id:true,numero_unidad:true,placa:true,estado:true}}),
    prisma.viajes.findMany({where:{cooperativa_id:coop,hojas_ruta:{grupo_id:grupoId},estado:{not:'CANCELADO'},agenda_bus:{inicio:{lt:fin},fin:{gt:inicio}}},include:{agenda_bus:{include:{buses:{select:{id:true,numero_unidad:true,placa:true}}}},frecuencias:{include:{dias_frecuencia:true,resoluciones:{select:{numero:true}},rutas:{include:{paradas_ruta:{orderBy:{orden:'asc'}}}}}}}}),
    prisma.agenda_bus.findMany({where:{cooperativa_id:coop,buses:{grupo_id:grupoId},activa:true,tipo:{in:['DESCANSO','MANTENIMIENTO']},inicio:{lt:fin},fin:{gt:inicio}},orderBy:{inicio:'asc'}}),
  ]);
  const comparar=new Intl.Collator('es',{numeric:true,sensitivity:'base'}).compare;
  buses.sort((a,b)=>comparar(a.numero_unidad,b.numero_unidad));
  const autorizadas=new Set(grupo.grupos_frecuencias.map(a=>a.frecuencia_id));
  const frecuencias=new Map(grupo.grupos_frecuencias.map(a=>[a.frecuencia_id,a.frecuencias]));
  for(const viaje of viajes) frecuencias.set(viaje.frecuencia_id,viaje.frecuencias);
  const filas:FilaMatriz[]=[...frecuencias.values()].sort((a,b)=>a.hora_salida.getTime()-b.hora_salida.getTime()||comparar(a.codigo,b.codigo)).map(f=>{
    const salida=f.hora_salida.toISOString().slice(11,16), inicial=instanteEnZona(desde,salida,ZONA), minutos=f.rutas.paradas_ruta.at(-1)?.minutos_desde_origen;
    const celdas=Object.fromEntries(fechas.map(d=>[d,viajes.filter(v=>v.frecuencia_id===f.id&&fechaLocal(v.agenda_bus.inicio)<=d&&fechaLocal(v.agenda_bus.fin)>=d&&v.agenda_bus.fin>instanteEnZona(d,'00:00',ZONA)).map(v=>({
      bus_id:v.agenda_bus.buses.id,unidad:v.agenda_bus.buses.numero_unidad,placa:v.agenda_bus.buses.placa,estado:v.estado,viaje_id:v.id,
      inicio:v.agenda_bus.inicio.toISOString(),fin:v.agenda_bus.fin.toISOString(),
      salida:horaLocal(v.agenda_bus.inicio),llegada:llegada(v.agenda_bus.inicio,v.agenda_bus.fin),continua:fechaLocal(v.agenda_bus.inicio)<d,
      detalle:`${fechaLocal(v.agenda_bus.inicio)} ${horaLocal(v.agenda_bus.inicio)} → ${fechaLocal(v.agenda_bus.fin)} ${horaLocal(v.agenda_bus.fin)}`,
    })).sort((a,b)=>comparar(a.unidad,b.unidad))]));
    return {id:f.id,tipo:'FRECUENCIA',nombre:f.rutas.nombre,codigo:f.codigo,ruta:f.rutas.nombre,resolucion:f.resoluciones.numero,salida,llegada:minutos===undefined?'':llegada(inicial,new Date(inicial.getTime()+minutos*60000)),dias:f.dias_frecuencia.map(d=>d.dia_iso),autorizada:autorizadas.has(f.id),activa:f.activa,celdas};
  });
  const noOperativas:Record<string,Record<string,Asignacion[]>>={PARADA:{},DESCANSO:{},MANTENIMIENTO:{},NO_DISPONIBLE:{}};
  for(const dia of fechas) {
    const diaInicio=instanteEnZona(dia,'00:00',ZONA),diaFin=new Date(diaInicio.getTime()+86400000);
    for(const tipo of Object.keys(noOperativas)) noOperativas[tipo]![dia]=[];
    for(const bus of buses) {
      const operando=viajes.some(v=>v.bus_id===bus.id&&v.agenda_bus.inicio<diaFin&&v.agenda_bus.fin>diaInicio);
      const bloqueos=agenda.filter(a=>a.bus_id===bus.id&&a.inicio<diaFin&&a.fin>diaInicio);
      for(const tipo of ['DESCANSO','MANTENIMIENTO']) {
        const coinciden=bloqueos.filter(a=>a.tipo===tipo);
        for(const a of coinciden) noOperativas[tipo]![dia]!.push({bus_id:bus.id,unidad:bus.numero_unidad,placa:bus.placa,estado:tipo,agenda_id:a.id,inicio:a.inicio.toISOString(),fin:a.fin.toISOString(),motivo:a.motivo,detalle:`${a.inicio.toISOString()} → ${a.fin.toISOString()}${a.motivo?' · '+a.motivo:''}`});
      }
      if(!operando&&!bloqueos.length) {
        const tipo=bus.estado==='ACTIVO'?'PARADA':bus.estado==='MANTENIMIENTO'?'MANTENIMIENTO':'NO_DISPONIBLE';
        noOperativas[tipo]![dia]!.push({bus_id:bus.id,unidad:bus.numero_unidad,placa:bus.placa,estado:tipo,detalle:tipo==='PARADA'?'Sin viaje ni bloqueo registrado en esta fecha':`Estado actual del bus: ${bus.estado}. Sin bloqueo fechado registrado.`});
      }
    }
  }
  const nombres:Record<string,string>={PARADA:'Parada',DESCANSO:'Descanso',MANTENIMIENTO:'Mantenimiento',NO_DISPONIBLE:'No disponible'};
  for(const [tipo,porFecha] of Object.entries(noOperativas)) {
    const cantidad=Math.max(0,...fechas.map(d=>porFecha[d]?.length??0));
    for(let i=0;i<cantidad;i++) filas.push({id:`${tipo}-${i+1}`,tipo,nombre:`${nombres[tipo]} ${i+1}`,celdas:Object.fromEntries(fechas.map(d=>[d,porFecha[d]?.[i]?[porFecha[d]![i]!]:[]]))});
  }
  return {grupo:{id:grupo.id,nombre:grupo.nombre,tipo:grupo.tipo,activo:grupo.activo},fechas,filas,total_buses:buses.length,
    leyenda:{PARADA:'Sin asignación ni bloqueo registrado; no es una parada de la ruta',DESCANSO:'Bloqueo de descanso registrado',MANTENIMIENTO:'Bloqueo registrado o estado actual del bus (ver detalle)',NO_DISPONIBLE:'Estado actual del bus; no reconstruye un estado histórico',EN_TRANSITO:'Continuación de un viaje iniciado un día anterior'},
  };
}
