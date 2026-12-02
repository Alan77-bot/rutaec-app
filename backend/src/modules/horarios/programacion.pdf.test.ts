import { test } from 'node:test';
import assert from 'node:assert/strict';
import { writeFile } from 'node:fs/promises';
import path from 'node:path';
import { renderizarPdfProgramacion } from './programacion.pdf.js';

function ejemplo() {
  const fechas=Array.from({length:8},(_,i)=>`2026-12-0${i+1}`);
  return {id:'programacion-sintetica-qa',estado:'PUBLICADA',version:2,desde:new Date('2026-12-01T00:00:00Z'),hasta:new Date('2026-12-08T00:00:00Z'),propuesta:{grupo:{nombre:'Flota provincial QA'},fechas,
    celdas:fechas.flatMap((fecha,dia)=>Array.from({length:26},(_,posicion)=>({fecha,posicion,bus_id:`b${posicion}`,unidad:String(40+posicion),placa:`QA-${40+posicion}`,nombre:`FRE-${posicion+1} Ambato - Cuenca por terminales intermedios autorizados`,resolucion:'ANT-2026-QA',tipo:(posicion+dia)%4===0?'PARADA':'FRECUENCIA',estado:'PROPUESTO',salida:`${fecha}T12:00:00Z`,llegada:`${fecha}T20:30:00Z`,sustitucion:null}))),
  }} as unknown as Parameters<typeof renderizarPdfProgramacion>[0];
}
test('el PDF organiza unidades y días sin alterar la programación publicada',async()=>{
  const p=ejemplo(),antes=JSON.stringify(p);
  const buffer=await renderizarPdfProgramacion(p,{nombre_comercial:'Cooperativa sintética QA',color_primario:'#9b253e'});
  assert.equal(buffer.subarray(0,5).toString(),'%PDF-');
  assert.ok(buffer.length>10000);
  assert.equal(JSON.stringify(p),antes);
  if(process.env.RUTAEC_PDF_QA_DIR) await writeFile(path.join(process.env.RUTAEC_PDF_QA_DIR,'hoja-unidades-qa.pdf'),buffer);
});
test('el render rechaza borradores sin emitir una copia publicada',async()=>{
  const p=ejemplo();p.estado='BORRADOR';
  await assert.rejects(()=>renderizarPdfProgramacion(p,{nombre_comercial:'QA'}),/Publica la programación/);
});
