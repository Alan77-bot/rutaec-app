import assert from 'node:assert/strict';
import {before,after,describe,it} from 'node:test';
import {randomBytes,randomUUID,createHash} from 'node:crypto';
import type {Server} from 'node:http';import type {AddressInfo} from 'node:net';
import bcrypt from 'bcryptjs';
import {mkdir,rename,readFile,readdir,writeFile} from 'node:fs/promises';
import {spawnSync} from 'node:child_process';
import path from 'node:path';

// Ejecutar en base QA con datos_prueba_viajes.sql y el complemento de reservas #17.
describe('CDCA-55 recuperación aislada',{skip:process.env.RUTAEC_TEST_CDCA55!=='1'},()=>{
  let prisma:typeof import('../../lib/prisma.js')['prisma'],servidor:Server,base:string;
  let cliente:Cuenta,oficina:Cuenta,segundo:Cuenta,coopId:string,viajeId:string,asientos:string[],bancoId:string;
  let indice=0;const compras:string[]=[],cuentas:string[]=[];
  type Cuenta={id:string;correo:string;clave:string;cookie:string};
  async function pedir(s:Cuenta|null,ruta:string,method='GET',body?:unknown){
    const multipart=body instanceof FormData;
    const r=await fetch(base+ '/api'+ruta,{method,headers:{Origin:'http://localhost:5173',...(s?.cookie?{Cookie:s.cookie}:{}),...(!multipart?{'Content-Type':'application/json'}:{})},body:multipart?body:body?JSON.stringify(body):undefined,signal:AbortSignal.timeout(15000)});
    const b=r.headers.get('content-type')?.includes('json')?await r.json():{bytes:(await r.arrayBuffer()).byteLength};
    return {status:r.status,b,cookie:r.headers.get('set-cookie')?.split(';')[0]??''};
  }
  async function entrar(c:Cuenta){const r=await pedir(null,'/usuarios/login','POST',{correo:c.correo,clave:c.clave});assert.equal(r.status,200,JSON.stringify(r.b));c.cookie=r.cookie;}
  async function cuenta(rol:'CLIENTE'|'OFICINISTA'){
    const clave=randomBytes(12).toString('hex');const correo=`qa.operaciones.${randomUUID()}@rutaec.example`;
    const u=await prisma.usuarios.create({data:{correo,nombres:'QA',apellidos:'Operaciones',tipo_documento:'OTRO',pais_documento:'EC',numero_documento:'QA-'+randomUUID(),telefono:'0990000000',password_hash:await bcrypt.hash(clave,12),activo:true,correo_verificado_en:new Date(),...(rol==='CLIENTE'?{roles_globales:{create:{rol}}}:{miembros_cooperativa:{create:{cooperativa_id:coopId,rol}}})}});
    cuentas.push(u.id);const c={id:u.id,correo,clave,cookie:''};await entrar(c);return c;
  }
  async function reservar(s=cliente,asientoId=asientos[indice++]){
    const r=await pedir(s,'/reservas/compras','POST',{viajeId,origen:'Ambato',destino:'Quito',claveIdempotencia:randomUUID(),pasajeros:[{asientoId,nombres:'QA',apellidos:'Reserva de prueba',tipoDocumento:'PASAPORTE',paisDocumento:'EC',documento:randomBytes(8).toString('hex').toUpperCase(),fechaNacimiento:'1990-01-01'}]});assert.equal(r.status,201,JSON.stringify(r.b));compras.push(r.b.datos.id);return r.b.datos;
  }
  function comprobante(compraId:string,importe:string){const f=new FormData();for(const [k,v] of Object.entries({compra_id:compraId,metodo:'TRANSFERENCIA',cuenta_bancaria_id:bancoId,clave_idempotencia:randomUUID(),numero_referencia:'QA-'+randomUUID(),fecha_operacion:new Intl.DateTimeFormat('en-CA',{timeZone:'America/Guayaquil'}).format(new Date()),importe_declarado:importe}))f.append(k,v);f.append('archivo',new Blob(['%PDF-1.4\nCOMPROBANTE SINTETICO QA SIN VALOR BANCARIO\n%%EOF'],{type:'application/pdf'}),'qa.pdf');return f;}
  async function presentar(c: {id:string;total:string}){const r=await pedir(cliente,'/pagos','POST',comprobante(c.id,String(c.total)));assert.equal(r.status,201,JSON.stringify(r.b));return prisma.revisiones.findFirstOrThrow({where:{pagos:{compra_id:c.id}}});}
  async function tomar(id:string,quien=oficina){const r=await pedir(quien,`/pagos/revisiones/${id}/tomar`,'POST',{});assert.equal(r.status,200,JSON.stringify(r.b));}
  before(async()=>{
    const url=new URL(process.env.DATABASE_URL!);assert.equal(url.hostname,'localhost');assert.equal(url.pathname,'/rutaec_cdca55_pruebas');assert.equal(process.env.TARJETA_MODO_DEMO,'true');for(const k of ['COMPROBANTES_DIR','DOCUMENTOS_DIR','PERSONALIZACION_DIR'])assert.ok(process.env[k]?.startsWith(process.env.RUNNER_TEMP+'/cdca55/'));
    ({prisma}=await import('../../lib/prisma.js'));for(const rol of ['CLIENTE','OFICINISTA'])await prisma.roles.upsert({where:{codigo:rol},update:{},create:{codigo:rol,nombre:rol}});
    const app=(await import('../../app.js')).default;servidor=await new Promise<Server>(resolve=>{const s=app.listen(0,'127.0.0.1',()=>resolve(s));});base=`http://127.0.0.1:${(servidor.address() as AddressInfo).port}`;
    const v=await prisma.viajes.findFirstOrThrow({where:{cooperativas:{ruc:'9990000000001'},estado:'PUBLICADO',agenda_bus:{inicio:{gt:new Date(Date.now()+2*86400000)}}},orderBy:{cierre_ventas:'asc'}});viajeId=v.id;coopId=v.cooperativa_id;
    const filas=await prisma.$queryRaw<{id:string}[]>`SELECT a.id FROM rutaec.asientos_viaje a WHERE a.viaje_id=${viajeId}::uuid AND a.vendible AND NOT EXISTS(SELECT 1 FROM rutaec.detalle_compra d WHERE d.viaje_id=a.viaje_id AND d.asiento_id=a.id AND d.estado IN ('RETENIDO','CONFIRMADO')) ORDER BY a.id`;asientos=filas.map(a=>a.id);assert.ok(asientos.length>=8);
    cliente=await cuenta('CLIENTE');oficina=await cuenta('OFICINISTA');segundo=await cuenta('OFICINISTA');
    bancoId=(await prisma.cuentas_bancarias.create({data:{cooperativa_id:coopId,banco:'BANCO FICTICIO QA',tipo:'AHORROS',numero:randomBytes(6).toString('hex'),titular:'QA SIN DINERO REAL'}})).id;
  });
  after(async()=>{
    if(prisma){
      // Las operaciones son sintéticas: no deben sumarse como ingresos reales.
      await prisma.pagos.updateMany({where:{compra_id:{in:compras}},data:{proveedor:'DEMO_SIN_COBRO',motivo:'QA: sin cobro real'}});
      const boletos=await prisma.boletos.findMany({where:{compra_id:{in:compras}}});for(const b of boletos)await prisma.boletos.update({where:{id:b.id},data:{datos_emision:{...(b.datos_emision as Record<string,never>),modo_demo:true},estado:'ANULADO',anulado_en:new Date(),motivo_anulacion:'Fin de prueba QA'}});
      await prisma.compras.updateMany({where:{id:{in:compras}},data:{estado:'CANCELADA',motivo:'Fin de prueba QA',finalizada_en:new Date()}});
      await prisma.tokens_acceso.updateMany({where:{usuario_id:{in:cuentas},revocado_en:null},data:{revocado_en:new Date()}});await prisma.$disconnect();
    }
    if(servidor)await new Promise<void>((resolve,reject)=>servidor.close(e=>e?reject(e):resolve()));
  });

  it('detecta ausencia, restaura respaldo y verifica documentos y pagos sin duplicar',async()=>{
    const dirs=[process.env.COMPROBANTES_DIR!,process.env.DOCUMENTOS_DIR!,process.env.PERSONALIZACION_DIR!];
    for(const d of dirs)await mkdir(d,{recursive:true});
    const diag=(nombre:string,code:number,extra={})=>{
      const r=spawnSync(process.execPath,['--import','tsx','scripts/verificar-almacenamiento.ts'],{encoding:'utf8',env:{...process.env,...extra}});
      console.log(nombre+'\n'+r.stdout+r.stderr);assert.equal(r.status,code);
      return r.stdout;
    };
    const c=await reservar(),form=comprobante(c.id,String(c.total));
    const pago=await pedir(cliente,'/pagos','POST',form);assert.equal(pago.status,201,JSON.stringify(pago.b));
    const p=await prisma.pagos.findFirstOrThrow({where:{compra_id:c.id}});
    const r=await prisma.revisiones.findFirstOrThrow({where:{pago_id:p.id}});await tomar(r.id);
    assert.equal((await pedir(oficina,`/pagos/revisiones/${r.id}/resolver`,'POST',{decision:'APROBAR',motivo:'QA aislado',importeVerificado:String(c.total),referencia:'QA-'+randomUUID()})).status,200);
    const boleto=await prisma.boletos.findFirstOrThrow({where:{compra_id:c.id}});
    const politica=await prisma.politicas_descuento.create({data:{codigo:'QA-'+randomUUID(),version:1,descripcion:'QA ficticia',porcentaje:'50',edad_minima:65,documento_requerido:'PASAPORTE',fuente_normativa:'QA no oficial',vigente_desde:new Date(Date.now()-86400000)}});
    const f=new FormData();for(const [k,v] of Object.entries({nombres:'QA',apellidos:'Documento ficticio',tipoDocumento:'PASAPORTE',paisDocumento:'EC',documento:randomBytes(8).toString('hex').toUpperCase(),fechaNacimiento:'1950-01-01',cooperativaId:coopId,politicaId:politica.id,validoHasta:new Date(Date.now()+86400000*365).toISOString().slice(0,10)}))f.append(k,v);f.append('archivo',new Blob(['%PDF-1.4\nIDENTIDAD FICTICIA\n%%EOF'],{type:'application/pdf'}),'qa.pdf');
    const envio=await pedir(cliente,'/reservas/descuentos/solicitar','POST',f);assert.equal(envio.status,201,JSON.stringify(envio.b));
    const v=await prisma.validaciones_descuento.findUniqueOrThrow({where:{id:envio.b.id}});
    const paths=[`/pagos/${p.id}/comprobante`,`/reservas/descuentos/documentos/${v.documento_id}`,`/boletos/${boleto.id}/pdf`,`/boletos/${boleto.id}/qr`];
    const download=async(ruta:string)=>{const r=await fetch(base+'/api'+ruta,{headers:{Cookie:cliente.cookie}});assert.equal(r.status,200,ruta);return Buffer.from(await r.arrayBuffer());};
    const before=await Promise.all(paths.map(download));
    const counts=async()=>[await prisma.pagos.count(),await prisma.boletos.count(),await prisma.archivos.count(),await prisma.comprobantes_pago.count()];
    const inicial=await counts();
    diag('SANO ANTES',0);
    diag('UMBRAL DE ESPACIO SIMULADO',1,{ALMACENAMIENTO_MINIMO_MB:'999999999999'});
    for(const d of dirs)await rename(d,d+'.respaldo');
    try{assert.match(diag('VOLUMEN AUSENTE',1),/Directorio ausente/);for(const d of dirs)await assert.rejects(readFile(d),{code:'ENOENT'});assert.deepEqual(await counts(),inicial);}
    finally{for(const d of dirs)await rename(d+'.respaldo',d);}
    diag('RESTAURADO',0);
    const despues=await Promise.all(paths.map(download));for(let i=0;i<before.length;i++){assert.ok(despues[i]!.length>0);if(i!==2)assert.deepEqual(despues[i],before[i]);}
    assert.equal((await pedir(cliente,'/pagos','POST',form)).status,200);assert.deepEqual(await counts(),inicial);
    const nuevo=await reservar();const nf=comprobante(nuevo.id,String(nuevo.total));const nr=await pedir(cliente,'/pagos','POST',nf);assert.equal(nr.status,201,JSON.stringify(nr.b));assert.equal((await pedir(cliente,'/pagos','POST',nf)).status,200);assert.equal(await prisma.pagos.count({where:{compra_id:nuevo.id}}),1);
    const np=await prisma.pagos.findFirstOrThrow({where:{compra_id:nuevo.id}});assert.ok((await download(`/pagos/${np.id}/comprobante`)).length>0);
    diag('SANO DESPUES DE NUEVA CARGA',0);
    for(const d of dirs)assert.ok(!(await readdir(d)).some(x=>x.startsWith('.sonda-')));
    console.log('EVIDENCIA: documentos históricos y QR idénticos; PDF accesible; pago previo y boleto sin duplicación; nueva carga y descarga correctas.');
  });
});
