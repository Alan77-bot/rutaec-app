import pg from 'pg';
import {randomUUID,createHash} from 'node:crypto';
import {writeFileSync} from 'node:fs';
const url=new URL(process.env.DATABASE_URL);
if(url.hostname!=='localhost'||!url.pathname.endsWith('_cdca28_pruebas')) throw Error('Base no aislada');
const pool=new pg.Pool({connectionString:url.toString()});
try {
 await pool.query("INSERT INTO rutaec.roles(codigo,nombre) VALUES('GERENTE','Gerente'),('ADMINISTRADOR','Administrador'),('OFICINISTA','Oficinista') ON CONFLICT DO NOTHING");
 const coops=(await pool.query("SELECT id FROM rutaec.cooperativas WHERE ruc IN ('9990000000001','9990000000002') ORDER BY ruc")).rows;
 const sessions=[];
 for(const [i,rol] of ['GERENTE','GERENTE','OFICINISTA','ADMINISTRADOR'].entries()){
 const id=randomUUID(),token=randomUUID().replaceAll('-','')+randomUUID().replaceAll('-','');
 await pool.query("INSERT INTO rutaec.usuarios(id,correo,nombres,apellidos,tipo_documento,numero_documento,telefono,password_hash,correo_verificado_en) VALUES($1::uuid,$2,'QA','Browser','OTRO',$1::uuid::text,'0000000000','!sin-acceso',now())",[id,'browser-'+id+'@rutaec.test']);
 await pool.query("INSERT INTO rutaec.tokens_acceso(usuario_id,proposito,token_hash,vence_en) VALUES($1,'REFRESH',$2,now()+interval '1 hour')",[id,createHash('sha256').update(token).digest('hex')]);
 if(i===3) await pool.query("INSERT INTO rutaec.roles_globales(usuario_id,rol) VALUES($1,$2)",[id,rol]);
 else await pool.query("INSERT INTO rutaec.miembros_cooperativa(cooperativa_id,usuario_id,rol) VALUES($1,$2,$3)",[coops[i===1?1:0].id,id,rol]);
 sessions.push(token);
 }
 const {rows:[g]}=await pool.query("SELECT id,cooperativa_id FROM rutaec.grupos_buses WHERE cooperativa_id=$1 LIMIT 1",[coops[0].id]);
 const {rows:[b]}=await pool.query("INSERT INTO rutaec.buses(cooperativa_id,grupo_id,placa,numero_unidad,color,marca_chasis,marca_carroceria,pisos,capacidad) VALUES($1,$2,'QAQ-2828','2828','Blanco','QA','QA',2,4) RETURNING id",[g.cooperativa_id,g.id]);
 await pool.query("INSERT INTO rutaec.asientos_bus(bus_id,numero,piso,fila,columna,categoria) VALUES($1,'1',1,1,1,'NORMAL'),($1,'2',1,1,2,'NORMAL'),($1,'3',2,1,1,'NORMAL'),($1,'4',2,1,2,'NORMAL')",[b.id]);
 writeFileSync('qa/cdca28/sessions.json',JSON.stringify(sessions),{mode:0o600});
} finally {await pool.end();}
