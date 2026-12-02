import { useEffect, useRef, useState } from 'react'
import Dialogo from '../../components/ui/Dialogo'

const hoy=()=>new Intl.DateTimeFormat('en-CA',{timeZone:'America/Guayaquil'}).format(new Date())
const hora=valor=>new Intl.DateTimeFormat('es-EC',{timeZone:'America/Guayaquil',day:'2-digit',month:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).format(new Date(valor))

export default function PropuestaRotacion({ datos, desde, hasta, cerrar }) {
  const [form,setForm]=useState(()=>({grupo_id:datos.grupo.id,desde:desde<hoy()?hoy():desde,hasta:hasta<hoy()?hoy():hasta,bus_ids:datos.buses.map(b=>b.id),frecuencia_ids:datos.filas.filter(f=>f.tipo==='FRECUENCIA'&&f.autorizada&&f.activa).map(f=>f.id),minutos_cierre:60}))
  const [respuesta,setRespuesta]=useState(null),[sustituciones,setSustituciones]=useState([]),[error,setError]=useState(''),[ocupado,setOcupado]=useState(false),[editar,setEditar]=useState(null)
  const [registro,setRegistro]=useState(null),[guardado,setGuardado]=useState(false),[lista,setLista]=useState([]),[recargar,setRecargar]=useState(0),[confirmar,setConfirmar]=useState(false)
  const claveGuardado=useRef(crypto.randomUUID()),clavePublicacion=useRef(crypto.randomUUID())
  const publicado=registro?.estado==='PUBLICADA', bloqueado=ocupado||publicado
  const peticion=useRef(null)
  useEffect(()=>()=>peticion.current?.abort(),[])
  useEffect(()=>{
    const c=new AbortController()
    fetch('/api/horarios/planificacion/programaciones?'+new URLSearchParams({grupo_id:datos.grupo.id}),{credentials:'include',signal:c.signal})
      .then(async r=>{const b=await r.json();if(!r.ok)throw new Error(b.error||'No se pudieron consultar los borradores');return b.datos})
      .then(v=>{if(!c.signal.aborted)setLista(v)})
      .catch(e=>{if(!c.signal.aborted)setError(e.message)})
    return()=>c.abort()
  },[datos.grupo.id,recargar])
  const cambiar=valor=>{setForm({...form,...valor});setRespuesta(null);setSustituciones([]);setGuardado(false);setError('')}
  const recuperar=p=>{
    const e=p.entrada
    setForm({grupo_id:e.grupo_id,desde:e.desde,hasta:e.hasta,bus_ids:e.bus_ids,frecuencia_ids:e.frecuencia_ids,minutos_cierre:e.minutos_cierre})
    setRegistro(p);setRespuesta(p.propuesta);setSustituciones(e.sustituciones||[]);setGuardado(true);setEditar(null);setConfirmar(false)
  }
  async function persistir(accion,id) {
    if(ocupado)return
    setOcupado(true);setError('');const c=new AbortController();peticion.current=c
    const base='/api/horarios/planificacion/programaciones'
    let url,opciones
    if(accion==='abrir'){url=`${base}/${id}`;opciones={}}
    else if(accion==='publicar'){url=`${base}/${registro.id}/publicar`;opciones={method:'POST',body:JSON.stringify({version:registro.version,clave_publicacion:clavePublicacion.current})}}
    else{url=registro?`${base}/${registro.id}`:base;opciones={method:registro?'PUT':'POST',body:JSON.stringify({clave_guardado:registro?.clave_guardado||claveGuardado.current,version:registro?.version,entrada:{...form,version:respuesta.version,sustituciones}})}}
    try{
      const r=await fetch(url,{credentials:'include',signal:c.signal,headers:{'Content-Type':'application/json'},...opciones})
      const b=await r.json();if(!r.ok)throw new Error(b.error||'No se pudo guardar la programación')
      if(!c.signal.aborted){recuperar(b.datos);setRecargar(v=>v+1)}
    }catch(e){if(!c.signal.aborted)setError(e.message)}finally{if(!c.signal.aborted)setOcupado(false)}
  }
  const mover=(campo,i,delta)=>{const lista=[...form[campo]];[lista[i],lista[i+delta]]=[lista[i+delta],lista[i]];cambiar({[campo]:lista})}
  async function descargarPdf() {
    if(ocupado||!publicado)return
    setOcupado(true);setError('');const c=new AbortController();peticion.current=c
    try{
      const r=await fetch(`/api/horarios/planificacion/programaciones/${registro.id}/pdf`,{credentials:'include',signal:c.signal})
      if(!r.ok){const b=await r.json();throw new Error(b.error||'No se pudo descargar la hoja de ruta')}
      if(!r.headers.get('Content-Type')?.includes('application/pdf'))throw new Error('La respuesta no contiene un PDF válido')
      const archivo=await r.blob();if(c.signal.aborted)return
      const url=URL.createObjectURL(archivo),enlace=document.createElement('a')
      enlace.href=url;enlace.download=`hoja-ruta-${registro.id}.pdf`;document.body.appendChild(enlace);enlace.click();enlace.remove()
      setTimeout(()=>URL.revokeObjectURL(url),30000)
    }catch(e){if(!c.signal.aborted)setError(e.message)}finally{if(!c.signal.aborted)setOcupado(false)}
  }
  async function calcular(nuevas=[],version) {
    if(ocupado)return
    setOcupado(true);setError('');const c=new AbortController();peticion.current=c
    try {
      const r=await fetch('/api/horarios/planificacion/propuesta',{method:'POST',credentials:'include',signal:c.signal,headers:{'Content-Type':'application/json'},body:JSON.stringify({...form,sustituciones:nuevas,...(version?{version}:{})})})
      const b=await r.json();if(!r.ok)throw new Error(b.error||'No se pudo calcular la propuesta')
      if(!c.signal.aborted){setRespuesta(b.datos);setSustituciones(nuevas);setEditar(null);setGuardado(false)}
    }catch(e){if(!c.signal.aborted)setError(e.message)}finally{if(!c.signal.aborted)setOcupado(false)}
  }
  const listado=(campo,titulo,elementos)=><section className="panel"><h3>{titulo}</h3><ol className="rotacion-orden">{form[campo].map((id,i)=><li key={id}><span>{elementos.find(e=>e.id===id)?.nombre||id}</span><button type="button" className="btn btn-claro" aria-label={`Subir posición ${i+1} de ${titulo}`} disabled={bloqueado||i===0} onClick={()=>mover(campo,i,-1)}>↑</button><button type="button" className="btn btn-claro" aria-label={`Bajar posición ${i+1} de ${titulo}`} disabled={bloqueado||i===form[campo].length-1} onClick={()=>mover(campo,i,1)}>↓</button><button type="button" className="btn btn-claro" disabled={bloqueado} onClick={()=>cambiar({[campo]:form[campo].filter(x=>x!==id)})}>Quitar</button></li>)}</ol><label>Agregar<select disabled={bloqueado} value="" onChange={e=>{if(e.target.value)cambiar({[campo]:[...form[campo],e.target.value]})}}><option value="">Selecciona…</option>{elementos.filter(e=>!form[campo].includes(e.id)).map(e=><option key={e.id} value={e.id}>{e.nombre}</option>)}</select></label></section>
  return <section className="rotacion-propuesta">
    <div className="hoja-resumen"><div><h3>Propuesta diagonal · {datos.grupo.nombre}</h3><p>Ordena las frecuencias y la columna inicial de buses. Cada día los buses avanzan una posición.</p></div><button className="btn btn-claro" disabled={ocupado} onClick={cerrar}>Cerrar propuesta</button></div>
    <section className="panel"><h3>Programaciones guardadas</h3><div className="acciones"><label>Recuperar<select value={registro?.id||''} disabled={ocupado} onChange={e=>{if(e.target.value)persistir('abrir',e.target.value)}}><option value="">Selecciona una programación…</option>{lista.map(p=><option key={p.id} value={p.id}>{p.desde.slice(0,10)} al {p.hasta.slice(0,10)} · {p.estado.toLowerCase()} · v{p.version}</option>)}</select></label><button className="btn btn-claro" disabled={ocupado} onClick={()=>setRecargar(v=>v+1)}>Actualizar lista</button><button className="btn btn-claro" disabled={ocupado} onClick={()=>{setRegistro(null);setRespuesta(null);setSustituciones([]);setGuardado(false);setError('');claveGuardado.current=crypto.randomUUID();clavePublicacion.current=crypto.randomUUID()}}>Nueva programación</button></div>{registro&&<p role="status">{publicado?'Publicada · solo lectura':`Borrador v${registro.version}`} · {guardado?'Sin cambios pendientes':'Cambios sin guardar'}{publicado&&` · ${registro.viajes.length} viajes publicados`}</p>}</section>
    <fieldset disabled={bloqueado} className="hoja-filtros acciones"><label>Desde<input type="date" required disabled={!!registro} min={hoy()} value={form.desde} onChange={e=>cambiar({desde:e.target.value})}/></label><label>Hasta<input type="date" required disabled={!!registro} min={form.desde} value={form.hasta} onChange={e=>cambiar({hasta:e.target.value})}/></label><label>Cierre de ventas (minutos)<input type="number" min="0" max="1440" value={form.minutos_cierre} onChange={e=>cambiar({minutos_cierre:Number(e.target.value)})}/></label></fieldset>
    <div className="rotacion-listas">{listado('frecuencia_ids','Posiciones de frecuencia',datos.filas.filter(f=>f.tipo==='FRECUENCIA'&&f.autorizada&&f.activa).map(f=>({id:f.id,nombre:`${f.codigo} · ${f.ruta} · ${f.salida}`})))}{listado('bus_ids','Orden inicial de buses',datos.buses.map(b=>({id:b.id,nombre:`Bus ${b.numero_unidad} · ${b.placa}${b.estado==='ACTIVO'?'':` · ${b.estado}`}`})))}</div>
    <p>{Math.max(0,form.bus_ids.length-form.frecuencia_ids.length)} posiciones de parada. La rotación avanza por día calendario aunque una frecuencia no opere. Para sustituir una celda, puedes dejar un bus de reserva fuera del orden inicial.</p>
    <div className="acciones"><button className="btn btn-claro" disabled={bloqueado||!datos.grupo.activo||!form.frecuencia_ids.length||form.bus_ids.length<form.frecuencia_ids.length} onClick={()=>calcular()}>{ocupado?'Procesando…':'Calcular propuesta'}</button><button className="btn btn-oscuro" disabled={bloqueado||!respuesta||guardado} onClick={()=>persistir('guardar')}>Guardar borrador</button><button className="btn btn-oscuro" disabled={bloqueado||!guardado||!registro||!respuesta||!!respuesta.conflictos} onClick={()=>setConfirmar(true)}>Revisar y publicar</button></div>
    {publicado&&<button className="btn btn-oscuro" disabled={ocupado} onClick={descargarPdf}>{ocupado?'Procesando…':'Descargar hoja de ruta PDF'}</button>}
    {error&&<p role="alert" className="auth-aviso">{error}</p>}
    {respuesta&&<><p role="status"><strong>{publicado?'Programación publicada.':'Propuesta sin publicar.'}</strong> {respuesta.conflictos} celdas con conflicto. {!publicado&&'Recalcular descarta las sustituciones actuales.'}</p><div className="hoja-matriz" role="region" aria-label="Propuesta diagonal editable" tabIndex={0}><table><caption>{datos.grupo.nombre} · Propuesta</caption><thead><tr><th scope="col">Posición</th>{respuesta.fechas.map(d=><th key={d} scope="col">{d.slice(8)}/{d.slice(5,7)}/{d.slice(0,4)}</th>)}</tr></thead><tbody>{form.bus_ids.map((_,p)=><tr key={p}><th scope="row">{respuesta.celdas.find(c=>c.posicion===p)?.nombre}</th>{respuesta.fechas.map(d=>{
      const c=respuesta.celdas.find(c=>c.fecha===d&&c.posicion===p)
      return <td key={d}><div className={`hoja-bus ${c.estado==='CONFLICTO'?'rotacion-conflicto':''}`}><strong>{c.estado==='CONFLICTO'?'Sin asignar':`Bus ${c.unidad}`}</strong>{c.estado==='CONFLICTO'&&<small>Previsto: Bus {c.unidad}</small>}<small>{c.placa}</small>{c.salida&&<small>{hora(c.salida)} → {hora(c.llegada)}</small>}<small>{publicado&&c.estado==='PROPUESTO'?'publicado':c.estado.replaceAll('_',' ').toLowerCase()}</small>{c.motivos.map(m=><small key={m}>{m}</small>)}{c.sustitucion&&<small>Sustituido: {c.sustitucion.motivo}</small>}{publicado&&registro.viajes.filter(v=>v.fecha.slice(0,10)===c.fecha&&v.posicion===c.posicion).map(v=><small key={v.viaje_id}>Viaje: {v.viaje_id}</small>)}<button className="btn btn-claro" disabled={bloqueado} onClick={()=>setEditar({fecha:d,posicion:p,bus_id:c.bus_id,motivo:c.sustitucion?.motivo||''})}>Sustituir bus</button></div></td>
    })}</tr>)}</tbody></table></div><p className="hoja-ayuda">Guardar conserva el borrador para otra sesión. Publicar crea todas las salidas operativas juntas. Actualiza la hoja para consultar los viajes publicados.</p></>}
    {confirmar&&<Dialogo panelProps={{'aria-labelledby':'publicar-programacion-titulo'}}><h3 id="publicar-programacion-titulo">Publicar programación</h3><p>Se crearán {respuesta.celdas.filter(c=>c.estado==='PROPUESTO').length} viajes de {datos.grupo.nombre}, del {form.desde} al {form.hasta}. Las posiciones de parada y días sin operación no crean viajes.</p><p>Se volverán a comprobar agenda y configuración. Después quedará de solo lectura.</p>{error&&<p role="alert">{error}</p>}<footer className="modal-footer"><button className="btn btn-claro" disabled={ocupado} onClick={()=>setConfirmar(false)}>Volver</button><button className="btn btn-oscuro" disabled={ocupado} onClick={()=>persistir('publicar')}>{ocupado?'Publicando…':'Confirmar publicación'}</button></footer></Dialogo>}
    {editar&&<Dialogo panelProps={{'aria-labelledby':'sustituir-bus-titulo'}}><h3 id="sustituir-bus-titulo">Sustituir bus · {editar.fecha}</h3><form onSubmit={e=>{e.preventDefault();calcular([...sustituciones.filter(s=>s.fecha!==editar.fecha||s.posicion!==editar.posicion),editar],respuesta.version)}}><fieldset disabled={ocupado}><label>Bus del grupo<select required value={editar.bus_id} onChange={e=>setEditar({...editar,bus_id:e.target.value})}>{datos.buses.map(b=><option key={b.id} value={b.id}>Bus {b.numero_unidad} · {b.placa}</option>)}</select></label><label>Motivo<textarea required minLength={5} maxLength={300} value={editar.motivo} onChange={e=>setEditar({...editar,motivo:e.target.value})}/></label></fieldset>{error&&<p role="alert">{error}</p>}<footer className="modal-footer"><button type="button" className="btn btn-claro" disabled={ocupado} onClick={()=>setEditar(null)}>Cancelar</button><button className="btn btn-oscuro" disabled={ocupado}>Validar sustitución</button></footer></form></Dialogo>}
  </section>
}
