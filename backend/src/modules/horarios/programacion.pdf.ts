import PDFDocument from 'pdfkit';
import { prisma } from '../../lib/prisma.js';
import { consultarProgramacion } from './programaciones.service.js';
import { ErrorHorarios } from './horarios.service.js';

const fechaHora=(valor:Date|string)=>new Intl.DateTimeFormat('es-EC',{timeZone:'America/Guayaquil',day:'2-digit',month:'2-digit',year:'numeric',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).format(new Date(valor));
const fecha=(valor:string)=>valor.split('-').reverse().join('/');

export async function generarPdfProgramacion(coop:string,id:string):Promise<Buffer> {
  const p=await consultarProgramacion(coop,id);
  if(p.estado!=='PUBLICADA') throw new ErrorHorarios(409,'Publica la programación antes de descargar la hoja de ruta');
  const cooperativa=await prisma.cooperativas.findUniqueOrThrow({where:{id:coop},select:{nombre_comercial:true}});
  const doc=new PDFDocument({size:'A3',layout:'landscape',margin:32,bufferPages:true,autoFirstPage:false,
    info:{Title:`Hoja de ruta ${p.propuesta.grupo.nombre}`,Author:cooperativa.nombre_comercial}});
  const partes:Buffer[]=[];
  const terminado=new Promise<Buffer>((resolve,reject)=>{doc.on('data',(b:Buffer)=>partes.push(b));doc.on('end',()=>resolve(Buffer.concat(partes)));doc.on('error',reject);});
  const emitido=fechaHora(new Date());
  const ancho=1126,primera=230,inicioX=32,altoCabecera=28;
  const posiciones=[...new Set(p.propuesta.celdas.map(c=>c.posicion))].sort((a,b)=>a-b);
  let y=0;
  function encabezado(dias:string[]) {
    doc.addPage();doc.fillColor('#16324f').font('Helvetica-Bold').fontSize(17).text(cooperativa.nombre_comercial,32,28,{width:ancho});
    doc.fontSize(13).text(`Hoja de ruta · ${p.propuesta.grupo.nombre}`,32,52,{width:ancho});
    doc.font('Helvetica').fontSize(9).fillColor('#334155').text(`PUBLICADA · Versión ${p.version} · ${fecha(p.desde.toISOString().slice(0,10))} al ${fecha(p.hasta.toISOString().slice(0,10))}`,32,74,{width:ancho});
    doc.fontSize(8).text(`Programación: ${p.id} · Emitido: ${emitido} (Ecuador continental)`,32,90,{width:ancho});
    doc.text('Parada = posición sin salida. No opera = frecuencia sin servicio ese día. Horarios incluyen fecha de llegada.',32,104,{width:ancho});
    y=126;const columna=(ancho-primera)/dias.length;
    doc.rect(inicioX,y,ancho,altoCabecera).fill('#eaf0f6');doc.fillColor('#16324f').font('Helvetica-Bold').fontSize(9);
    doc.text('Posición / frecuencia',inicioX+6,y+8,{width:primera-12});
    dias.forEach((d,i)=>doc.text(fecha(d),inicioX+primera+i*columna+6,y+8,{width:columna-12}));
    y+=altoCabecera;
  }
  for(let comienzo=0;comienzo<p.propuesta.fechas.length;comienzo+=7) {
    const dias=p.propuesta.fechas.slice(comienzo,comienzo+7),columna=(ancho-primera)/dias.length;
    encabezado(dias);
    for(const posicion of posiciones) {
      const filas=dias.map(d=>p.propuesta.celdas.find(c=>c.posicion===posicion&&c.fecha===d)!);
      const textos=filas.map(c=>{
        if(c.tipo==='PARADA') return `Bus ${c.unidad}\n${c.placa}\nParada`;
        if(c.estado==='NO_OPERA') return `Bus previsto ${c.unidad}\nNo opera`;
        return `Bus ${c.unidad}\n${c.placa}\nSale: ${fechaHora(c.salida!)}\nLlega: ${fechaHora(c.llegada!)}${c.sustitucion?'\nSustitución registrada':''}`;
      });
      const nombre=filas[0]!.nombre;
      doc.font('Helvetica-Bold').fontSize(9);
      const altoNombre=doc.heightOfString(nombre,{width:primera-12})+16;
      doc.font('Helvetica');
      const alto=Math.max(46,altoNombre,...textos.map(t=>doc.heightOfString(t,{width:columna-12})+16));
      if(y+alto>doc.page.height-62) encabezado(dias);
      const valores=[nombre,...textos];let x=inicioX;
      valores.forEach((texto,i)=>{
        const w=i===0?primera:columna;
        doc.rect(x,y,w,alto).fillAndStroke(i===0?'#f3f6fa':'#ffffff','#d4dfe9');
        doc.fillColor('#172033').font(i===0?'Helvetica-Bold':'Helvetica').fontSize(9).text(texto,x+6,y+8,{width:w-12,height:alto-12});x+=w;
      });
      y+=alto;
    }
  }
  const paginas=doc.bufferedPageRange();
  for(let i=paginas.start;i<paginas.start+paginas.count;i++) {
    doc.switchToPage(i);doc.font('Helvetica').fontSize(8).fillColor('#526478').text(`Página ${i+1} de ${paginas.count} · Copia de programación publicada; sin datos de pasajeros ni pagos`,32,doc.page.height-42,{width:ancho,lineBreak:false});
  }
  doc.end();return terminado;
}
