import { Prisma } from '../../generated/prisma/client.js';
import { prisma } from '../../lib/prisma.js';
import { ErrorHorarios } from './horarios.service.js';
const Dinero = Prisma.Decimal.clone({ precision: 50, rounding: Prisma.Decimal.ROUND_HALF_UP });
type Parada = { orden: number; permite_subida: boolean; permite_bajada: boolean };
export function tramosTarifables(paradas: Parada[]) {
  return paradas.flatMap(o => paradas.filter(d => d.orden > o.orden && o.permite_subida && d.permite_bajada).map(d => ({ origen_orden:o.orden, destino_orden:d.orden, clave:`${o.orden}-${d.orden}` })));
}
function decimal(valor: unknown, nombre: string, maximo: string, cero = false) {
  const texto = typeof valor === 'string' || typeof valor === 'number' ? String(valor) : '';
  if (!/^\d{1,9}(\.\d{1,4})?$/.test(texto)) throw new ErrorHorarios(400, `${nombre}: usa un decimal válido (máximo 4 decimales)`);
  const n = new Prisma.Decimal(texto);
  if ((cero ? n.lt(0) : n.lte(0)) || n.gt(maximo)) throw new ErrorHorarios(400, `${nombre}: valor fuera de rango`);
  return n;
}
export function calcularImporte(base: string, factor: string, porcentaje: string) {
  return new Dinero(base).mul(factor).mul(new Dinero(1).add(new Dinero(porcentaje).div(100))).toDecimalPlaces(2, Prisma.Decimal.ROUND_HALF_UP);
}
async function frecuenciaPropia(id: string, coop: string, db: Prisma.TransactionClient = prisma) {
  const f = await db.frecuencias.findFirst({ where:{id,cooperativa_id:coop}, include:{rutas:{include:{paradas_ruta:{orderBy:{orden:'asc'},include:{terminales:{include:{ciudades:true}}}}}}} });
  if (!f) throw new ErrorHorarios(404, 'La frecuencia no existe en tu cooperativa');
  return f;
}
export async function consultarTarifas(id: string, coop: string) {
  const f = await frecuenciaPropia(id, coop);
  const [config,categorias] = await Promise.all([
    prisma.tarifas_frecuencia.findUnique({where:{frecuencia_id:id}}),
    prisma.categorias_asiento.findMany({where:{cooperativa_id:coop,activa:true},orderBy:{nombre:'asc'}}),
  ]);
  const tramos = tramosTarifables(f.rutas.paradas_ruta).map(t => ({...t,
    nombre:`${f.rutas.paradas_ruta.find(p=>p.orden===t.origen_orden)?.terminales.ciudades.nombre} → ${f.rutas.paradas_ruta.find(p=>p.orden===t.destino_orden)?.terminales.ciudades.nombre}`,
    completo:t.origen_orden===f.rutas.paradas_ruta[0]?.orden && t.destino_orden===f.rutas.paradas_ruta.at(-1)?.orden,
  }));
  const factores=(config?.tramos??{}) as Record<string,string>, porcentajes=(config?.porcentajes??{}) as Record<string,string>;
  return {frecuencia:{id:f.id,codigo:f.codigo,ruta:f.rutas.nombre},categorias,tramos,
    config:config?{base:config.base.toString(),tramos:factores,porcentajes,fuente_normativa:config.fuente_normativa,version:config.version}:null,
    calculos:config?tramos.flatMap(t=>factores[t.clave]===undefined?[]:categorias.flatMap(c=>porcentajes[c.codigo]===undefined?[]:[{tramo:t.nombre,categoria:c.nombre,importe:calcularImporte(config.base.toString(),factores[t.clave]!,porcentajes[c.codigo]!).toFixed(2)}])):[],
  };
}
export async function guardarTarifas(id: string, coop: string, cuerpo: unknown) {
  if (!cuerpo || typeof cuerpo!=='object') throw new ErrorHorarios(400,'Completa la configuración');
  const b=cuerpo as Record<string,unknown>, base=decimal(b.base,'Precio base','999999999.999');
  if(base.decimalPlaces()>3) throw new ErrorHorarios(400,'La base admite hasta 3 decimales');
  const fuente=typeof b.fuente_normativa==='string'?b.fuente_normativa.trim():'';
  if(fuente.length<3||fuente.length>200||!Number.isInteger(b.version)||Number(b.version)<0) throw new ErrorHorarios(400,'Indica fuente normativa (3–200 caracteres) y versión válida');
  if(!b.tramos||typeof b.tramos!=='object'||!b.porcentajes||typeof b.porcentajes!=='object') throw new ErrorHorarios(400,'Completa factores y porcentajes');
  await prisma.$transaction(async tx=>{
    await tx.$queryRaw`SELECT id FROM rutaec.frecuencias WHERE id=${id}::uuid AND cooperativa_id=${coop}::uuid FOR UPDATE`;
    const f=await frecuenciaPropia(id,coop,tx), tramos:Record<string,string>={}, porcentajes:Record<string,string>={};
    for(const t of tramosTarifables(f.rutas.paradas_ruta)) {
      const factor=decimal((b.tramos as Record<string,unknown>)[t.clave],`Factor ${t.clave}`,'1');
      if(t.origen_orden===f.rutas.paradas_ruta[0]?.orden&&t.destino_orden===f.rutas.paradas_ruta.at(-1)?.orden&&!factor.eq(1)) throw new ErrorHorarios(400,'El tramo completo debe tener factor 1');
      tramos[t.clave]=factor.toString();
    }
    const categorias=await tx.categorias_asiento.findMany({where:{cooperativa_id:coop,activa:true}});
    for(const [codigo,valor] of Object.entries(b.porcentajes as Record<string,unknown>)) {
      if(!categorias.some(c=>c.codigo===codigo)) throw new ErrorHorarios(400,'Categoría inactiva o ajena a la cooperativa');
      porcentajes[codigo]=decimal(valor,`Porcentaje ${codigo}`,'1000',true).toString();
    }
    if(!Object.keys(porcentajes).length) throw new ErrorHorarios(400,'Configura al menos una categoría');
    for(const factor of Object.values(tramos)) for(const porcentaje of Object.values(porcentajes)) {
      const importe=calcularImporte(base.toString(),factor,porcentaje);
      if(importe.lte(0)||importe.gt('9999999999.99')) throw new ErrorHorarios(400,'El importe calculado debe ser positivo y caber en la moneda del sistema');
    }
    const actual=await tx.tarifas_frecuencia.findUnique({where:{frecuencia_id:id}});
    if((actual?.version??0)!==b.version) throw new ErrorHorarios(409,'Otro usuario cambió la tarifa. Cierra y vuelve a abrir la configuración.');
    const datos={base,tramos,porcentajes,fuente_normativa:fuente,actualizado_en:new Date()};
    if(actual) await tx.tarifas_frecuencia.update({where:{frecuencia_id:id},data:{...datos,version:{increment:1}}});
    else await tx.tarifas_frecuencia.create({data:{...datos,frecuencia_id:id,cooperativa_id:coop}});
  });
  return consultarTarifas(id,coop);
}
export async function tarifasParaPublicar(tx:Prisma.TransactionClient,id:string,coop:string,codigos:string[],paradas:Parada[]) {
  await tx.$queryRaw`SELECT frecuencia_id FROM rutaec.tarifas_frecuencia WHERE frecuencia_id=${id}::uuid AND cooperativa_id=${coop}::uuid FOR SHARE`;
  const config=await tx.tarifas_frecuencia.findUnique({where:{frecuencia_id:id}});
  if(!config||config.cooperativa_id!==coop) throw new ErrorHorarios(409,'Configura primero las tarifas de esta frecuencia en Rutas y frecuencias.');
  await tx.$queryRaw`SELECT codigo FROM rutaec.categorias_asiento WHERE cooperativa_id=${coop}::uuid AND codigo=ANY(${[...new Set(codigos)]}::text[]) FOR SHARE`;
  const categorias=await tx.categorias_asiento.findMany({where:{cooperativa_id:coop,codigo:{in:[...new Set(codigos)]},activa:true}});
  if(categorias.length!==new Set(codigos).size) throw new ErrorHorarios(409,'El bus tiene categorías inactivas o sin catálogo');
  const factores=config.tramos as Record<string,string>, porcentajes=config.porcentajes as Record<string,string>;
  return tramosTarifables(paradas).flatMap(t=>categorias.map(c=>{
    if(factores[t.clave]===undefined||porcentajes[c.codigo]===undefined) throw new ErrorHorarios(409,`Falta factor o porcentaje para ${t.clave} / ${c.nombre}. Actualiza las tarifas de la frecuencia.`);
    return {origen_orden:t.origen_orden,destino_orden:t.destino_orden,categoria:c.codigo,
      importe:calcularImporte(config.base.toString(),factores[t.clave]!,porcentajes[c.codigo]!),fuente_normativa:config.fuente_normativa,
      calculo_snapshot:{frecuencia_id:id,version:config.version,base:config.base.toString(),factor:factores[t.clave]!,porcentaje:porcentajes[c.codigo]!,categoria:c.codigo,categoria_version:c.version,fuente_normativa:config.fuente_normativa,moneda:'USD',formula:'base*factor*(1+porcentaje/100)',redondeo:'HALF_UP_2'},
    };
  }));
}
