import { createHash } from 'node:crypto';
import { Prisma } from '../../generated/prisma/client.js';
import { prisma } from '../../lib/prisma.js';
import { ErrorHorarios } from './horarios.service.js';
import { rangoMatriz } from './matriz.service.js';
import { diaIso, fechaUtc, hoyEn, instanteEnZona } from './horarios.programacion.js';
import { calcularImporte, tramosTarifables } from './tarifas.service.js';

const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
interface Sustitucion { fecha:string; posicion:number; bus_id:string; motivo:string }
interface Entrada {grupo_id:string;desde:string;hasta:string;bus_ids:string[];frecuencia_ids:string[];minutos_cierre:number;version?:string;sustituciones:Sustitucion[]}
function validar(cuerpo:unknown):Entrada {
  if(!cuerpo||typeof cuerpo!=='object') throw new ErrorHorarios(400,'Completa los datos de la propuesta');
  const b=cuerpo as Record<string,unknown>;
  const ids=(valor:unknown,nombre:string)=>{
    if(!Array.isArray(valor)||!valor.length||valor.length>50||valor.some(id=>typeof id!=='string'||!uuid.test(id))||new Set(valor).size!==valor.length) throw new ErrorHorarios(400,`${nombre}: selecciona de 1 a 50 elementos distintos`);
    return valor as string[];
  };
  if(typeof b.grupo_id!=='string'||!uuid.test(b.grupo_id)||typeof b.desde!=='string'||typeof b.hasta!=='string') throw new ErrorHorarios(400,'Selecciona grupo y fechas válidos');
  rangoMatriz(b.desde,b.hasta);
  if(b.desde<hoyEn('America/Guayaquil')) throw new ErrorHorarios(400,'La propuesta debe comenzar hoy o después');
  const bus_ids=ids(b.bus_ids,'Buses'),frecuencia_ids=ids(b.frecuencia_ids,'Frecuencias');
  if(bus_ids.length<frecuencia_ids.length) throw new ErrorHorarios(400,'Selecciona al menos un bus por posición de frecuencia');
  if(!Number.isInteger(b.minutos_cierre)||Number(b.minutos_cierre)<0||Number(b.minutos_cierre)>1440) throw new ErrorHorarios(400,'Cierre de ventas: usa de 0 a 1440 minutos');
  const sustituciones=b.sustituciones??[];
  if(!Array.isArray(sustituciones)||sustituciones.length>1550) throw new ErrorHorarios(400,'Sustituciones inválidas');
  const claves=new Set<string>();
  for(const s of sustituciones) {
    if(!s||typeof s!=='object'||typeof s.fecha!=='string'||s.fecha<b.desde||s.fecha>b.hasta||!Number.isInteger(s.posicion)||s.posicion<0||s.posicion>=bus_ids.length||typeof s.bus_id!=='string'||!uuid.test(s.bus_id)||typeof s.motivo!=='string'||s.motivo.trim().length<5||s.motivo.trim().length>300) throw new ErrorHorarios(400,'Cada sustitución necesita fecha, posición, bus y motivo de 5 a 300 caracteres');
    rangoMatriz(s.fecha,s.fecha);
    const clave=`${s.fecha}/${s.posicion}`;
    if(claves.has(clave)) throw new ErrorHorarios(400,'Hay sustituciones duplicadas para una celda');
    claves.add(clave);
  }
  if(sustituciones.length&&(typeof b.version!=='string'||! /^[a-f0-9]{64}$/.test(b.version))) throw new ErrorHorarios(409,'Vuelve a calcular la propuesta antes de sustituir un bus');
  return {grupo_id:b.grupo_id,desde:b.desde,hasta:b.hasta,bus_ids,frecuencia_ids,minutos_cierre:Number(b.minutos_cierre),version:typeof b.version==='string'?b.version:undefined,sustituciones};
}

// Una posición por bus y un desplazamiento por día calendario, incluso si no opera.
export function indiceDiagonal(posicion:number,dia:number,cantidad:number) {
  return ((posicion-dia)%cantidad+cantidad)%cantidad;
}
export function patronDiagonal(fechas:string[],buses:string[],frecuencias:string[]) {
  return fechas.flatMap((fecha,d)=>buses.map((_,posicion)=>({fecha,posicion,
    bus_id:buses[indiceDiagonal(posicion,d,buses.length)]!,frecuencia_id:frecuencias[posicion]??null,
  })));
}

export async function proponerRotacion(coop:string,cuerpo:unknown,db?:Prisma.TransactionClient) {
  const b=validar(cuerpo),fechas=rangoMatriz(b.desde,b.hasta);
  // Snapshot consistente de lecturas. No crea hojas, agenda, viajes ni borradores.
  const leer=async(tx:Prisma.TransactionClient)=>{
    const grupo=await tx.grupos_buses.findFirst({where:{id:b.grupo_id,cooperativa_id:coop},include:{
      grupos_frecuencias:{orderBy:{frecuencia_id:'asc'},include:{frecuencias:{include:{dias_frecuencia:{orderBy:{dia_iso:'asc'}},resoluciones:true,tarifa_configuracion:true,rutas:{include:{paradas_ruta:{orderBy:{orden:'asc'}}}}}}}},
      buses:{orderBy:{id:'asc'},include:{asientos_bus:{where:{activo:true},orderBy:{id:'asc'}}}},
    }});
    if(!grupo) throw new ErrorHorarios(404,'El grupo no existe en tu cooperativa');
    if(!grupo.activo) throw new ErrorHorarios(409,'El grupo está inactivo');
    const frecuencias=b.frecuencia_ids.map(id=>grupo.grupos_frecuencias.find(a=>a.frecuencia_id===id)?.frecuencias);
    if(frecuencias.some(f=>!f)) throw new ErrorHorarios(400,'Selecciona solo frecuencias autorizadas para este grupo');
    if(b.bus_ids.some(id=>!grupo.buses.some(bus=>bus.id===id))||b.sustituciones.some(s=>!grupo.buses.some(bus=>bus.id===s.bus_id))) throw new ErrorHorarios(400,'Todos los buses deben pertenecer al grupo seleccionado');
    const inicio=new Date(Math.min(+instanteEnZona(b.desde,'00:00','America/Guayaquil'),...frecuencias.map(f=>+instanteEnZona(b.desde,f!.hora_salida.toISOString().slice(11,16),f!.zona_horaria))));
    const fin=new Date(Math.max(+instanteEnZona(b.hasta,'00:00','America/Guayaquil')+86400000,...frecuencias.map(f=>+instanteEnZona(b.hasta,f!.hora_salida.toISOString().slice(11,16),f!.zona_horaria)+(f!.rutas.paradas_ruta.at(-1)?.minutos_desde_origen??0)*60000)));
    const agenda=await tx.agenda_bus.findMany({where:{cooperativa_id:coop,bus_id:{in:grupo.buses.map(bus=>bus.id)},activa:true,inicio:{lt:fin},fin:{gt:inicio}},orderBy:{id:'asc'}});
    const existentes=await tx.viajes.findMany({where:{cooperativa_id:coop,frecuencia_id:{in:b.frecuencia_ids},estado:{not:'CANCELADO'},agenda_bus:{inicio:{gte:inicio,lt:fin}}},select:{id:true,frecuencia_id:true,agenda_bus:{select:{inicio:true}}},orderBy:{id:'asc'}});
    const categorias=await tx.categorias_asiento.findMany({where:{cooperativa_id:coop,activa:true},orderBy:{codigo:'asc'}});
    return {grupo,agenda,existentes,categorias};
  };
  const snapshot=db?await leer(db):await prisma.$transaction(leer,{isolationLevel:'RepeatableRead'});
  const {grupo,agenda,existentes,categorias}=snapshot;
  const {version:_version,sustituciones:_sustituciones,...base}=b;
  const version=createHash('sha256').update(JSON.stringify({base,snapshot})).digest('hex');
  if(b.version&&b.version!==version) throw new ErrorHorarios(409,'Cambió la agenda o la configuración. Vuelve a calcular la propuesta y revisa las sustituciones.');
  const ahora=new Date();
  const celdas=patronDiagonal(fechas,b.bus_ids,b.frecuencia_ids).map(({fecha,posicion:p,bus_id:original})=>{
    const sustitucion=b.sustituciones.find(s=>s.fecha===fecha&&s.posicion===p);
    const bus=grupo.buses.find(bus=>bus.id===(sustitucion?.bus_id??original))!;
    const f=p<b.frecuencia_ids.length?grupo.grupos_frecuencias.find(a=>a.frecuencia_id===b.frecuencia_ids[p])!.frecuencias:null;
    const opera=!!f?.dias_frecuencia.some(dia=>dia.dia_iso===diaIso(fecha));
    const inicio=f?instanteEnZona(fecha,f.hora_salida.toISOString().slice(11,16),f.zona_horaria):instanteEnZona(fecha,'00:00','America/Guayaquil');
    const duracion=f?.rutas.paradas_ruta.at(-1)?.minutos_desde_origen??0;
    const fin=new Date(inicio.getTime()+(f?duracion*60000:86400000));
    const motivos:string[]=[];
    if(bus.estado!=='ACTIVO') motivos.push(`Bus ${bus.estado.toLowerCase()}`);
    if(f&&opera) {
      if(!f.activa||!f.rutas.activa) motivos.push('Frecuencia o ruta inactiva');
      if(fechaUtc(fecha)<f.resoluciones.vigente_desde||(f.resoluciones.vigente_hasta&&fechaUtc(fecha)>f.resoluciones.vigente_hasta)) motivos.push('Resolución no vigente para esta fecha');
      if(f.rutas.paradas_ruta.length<2||duracion<=0) motivos.push('Recorrido sin duración válida');
      if(bus.asientos_bus.length!==bus.capacidad||bus.asientos_bus.some(a=>a.piso>bus.pisos)) motivos.push('Distribución de asientos incompleta o inválida');
      if(new Date(inicio.getTime()-b.minutos_cierre*60000)<=ahora) motivos.push('El cierre de ventas ya pasó');
      if(existentes.some(v=>v.frecuencia_id===f.id&&+v.agenda_bus.inicio===+inicio)) motivos.push('Ya existe un viaje para esta frecuencia y salida');
      const config=f.tarifa_configuracion;
      if(!config) motivos.push('Falta configurar las tarifas');
      else {
        const factores=config.tramos as Record<string,string>,porcentajes=config.porcentajes as Record<string,string>;
        const codigos=[...new Set(bus.asientos_bus.map(a=>a.categoria))];
        if(codigos.some(c=>!categorias.some(cat=>cat.codigo===c))) motivos.push('Categoría de asiento inactiva o sin catálogo');
        try { for(const t of tramosTarifables(f.rutas.paradas_ruta)) for(const c of codigos) {
          if(factores[t.clave]===undefined||porcentajes[c]===undefined) throw new Error();
          const importe=calcularImporte(config.base.toString(),factores[t.clave]!,porcentajes[c]!);
          if(!importe.isFinite()||importe.lte(0)||importe.gt('9999999999.99')) throw new Error();
        }} catch { motivos.push('Tarifas incompletas o fuera de rango'); }
      }
    }
    for(const a of agenda.filter(a=>a.bus_id===bus.id&&a.inicio<fin&&a.fin>inicio)) motivos.push(`Agenda: ${a.tipo.toLowerCase()} (${a.inicio.toISOString()} → ${a.fin.toISOString()})`);
    return {fecha,posicion:p,tipo:f?'FRECUENCIA':'PARADA',frecuencia_id:f?.id??null,codigo:f?.codigo??null,ruta:f?.rutas.nombre??null,resolucion:f?.resoluciones.numero??null,nombre:f?`${f.codigo} · ${f.rutas.nombre}`:`Parada ${p-b.frecuencia_ids.length+1}`,bus_id:bus.id,unidad:bus.numero_unidad,placa:bus.placa,original_bus_id:original,salida:f?inicio.toISOString():null,llegada:f?fin.toISOString():null,opera,sustitucion:sustitucion?{motivo:sustitucion.motivo.trim()}:null,motivos,inicio,fin};
  });
  for(const c of celdas) {
    const cruces=celdas.filter(o=>o!==c&&o.bus_id===c.bus_id&&o.fecha===c.fecha);
    if(cruces.length) c.motivos.push('El bus ocupa otra posición el mismo día; usa un bus de reserva');
    if(c.tipo==='FRECUENCIA'&&c.opera&&celdas.some(o=>o!==c&&o.tipo==='FRECUENCIA'&&o.opera&&o.bus_id===c.bus_id&&o.inicio<c.fin&&o.fin>c.inicio)) c.motivos.push('Solapamiento con otra celda de la propuesta');
  }
  // Sustituir una celda no omite conflictos silenciosamente: el servidor rechaza.
  for(const s of b.sustituciones) {
    const c=celdas.find(c=>c.fecha===s.fecha&&c.posicion===s.posicion)!;
    if(c.motivos.length) throw new ErrorHorarios(409,`Sustitución rechazada: ${c.motivos.join('; ')}`);
  }
  return {version,grupo:{id:grupo.id,nombre:grupo.nombre},fechas,
    celdas:celdas.map(({inicio:_inicio,fin:_fin,...c})=>({...c,estado:c.motivos.length?'CONFLICTO':c.tipo==='PARADA'?'PARADA':c.opera?'PROPUESTO':'NO_OPERA'})),
    conflictos:celdas.filter(c=>c.motivos.length).length,publicados:0};
}
