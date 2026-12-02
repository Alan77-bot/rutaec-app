import { useEffect, useRef, useState } from 'react'
import Dialogo from '../../components/ui/Dialogo'

const hoy=()=>new Intl.DateTimeFormat('en-CA',{timeZone:'America/Guayaquil'}).format(new Date())
const hora=valor=>new Intl.DateTimeFormat('es-EC',{timeZone:'America/Guayaquil',day:'2-digit',month:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).format(new Date(valor))

export default function PropuestaRotacion({ datos, desde, hasta, cerrar }) {
  const [form,setForm]=useState(()=>({grupo_id:datos.grupo.id,desde:desde<hoy()?hoy():desde,hasta:hasta<hoy()?hoy():hasta,bus_ids:datos.buses.map(b=>b.id),frecuencia_ids:datos.filas.filter(f=>f.tipo==='FRECUENCIA'&&f.autorizada&&f.activa).map(f=>f.id),minutos_cierre:60}))
  const [respuesta,setRespuesta]=useState(null),[sustituciones,setSustituciones]=useState([]),[error,setError]=useState(''),[ocupado,setOcupado]=useState(false),[editar,setEditar]=useState(null)
  const peticion=useRef(null)
  useEffect(()=>()=>peticion.current?.abort(),[])
  const cambiar=valor=>{setForm({...form,...valor});setRespuesta(null);setSustituciones([]);setError('')}
  const mover=(campo,i,delta)=>{const lista=[...form[campo]];[lista[i],lista[i+delta]]=[lista[i+delta],lista[i]];cambiar({[campo]:lista})}
  async function calcular(nuevas=[],version) {
    if(ocupado)return
    setOcupado(true);setError('');const c=new AbortController();peticion.current=c
    try {
      const r=await fetch('/api/horarios/planificacion/propuesta',{method:'POST',credentials:'include',signal:c.signal,headers:{'Content-Type':'application/json'},body:JSON.stringify({...form,sustituciones:nuevas,...(version?{version}:{})})})
      const b=await r.json();if(!r.ok)throw new Error(b.error||'No se pudo calcular la propuesta')
      if(!c.signal.aborted){setRespuesta(b.datos);setSustituciones(nuevas);setEditar(null)}
    }catch(e){if(!c.signal.aborted)setError(e.message)}finally{if(!c.signal.aborted)setOcupado(false)}
  }
  const listado=(campo,titulo,elementos)=><section className="panel"><h3>{titulo}</h3><ol className="rotacion-orden">{form[campo].map((id,i)=><li key={id}><span>{elementos.find(e=>e.id===id)?.nombre||id}</span><button type="button" className="btn btn-claro" aria-label={`Subir posición ${i+1} de ${titulo}`} disabled={ocupado||i===0} onClick={()=>mover(campo,i,-1)}>↑</button><button type="button" className="btn btn-claro" aria-label={`Bajar posición ${i+1} de ${titulo}`} disabled={ocupado||i===form[campo].length-1} onClick={()=>mover(campo,i,1)}>↓</button><button type="button" className="btn btn-claro" disabled={ocupado} onClick={()=>cambiar({[campo]:form[campo].filter(x=>x!==id)})}>Quitar</button></li>)}</ol><label>Agregar<select disabled={ocupado} value="" onChange={e=>{if(e.target.value)cambiar({[campo]:[...form[campo],e.target.value]})}}><option value="">Selecciona…</option>{elementos.filter(e=>!form[campo].includes(e.id)).map(e=><option key={e.id} value={e.id}>{e.nombre}</option>)}</select></label></section>
  return <section className="rotacion-propuesta">
    <div className="hoja-resumen"><div><h3>Propuesta diagonal · {datos.grupo.nombre}</h3><p>Ordena las frecuencias y la columna inicial de buses. Cada día los buses avanzan una posición.</p></div><button className="btn btn-claro" disabled={ocupado} onClick={cerrar}>Cerrar propuesta</button></div>
    <fieldset disabled={ocupado} className="hoja-filtros acciones"><label>Desde<input type="date" required min={hoy()} value={form.desde} onChange={e=>cambiar({desde:e.target.value})}/></label><label>Hasta<input type="date" required min={form.desde} value={form.hasta} onChange={e=>cambiar({hasta:e.target.value})}/></label><label>Cierre de ventas (minutos)<input type="number" min="0" max="1440" value={form.minutos_cierre} onChange={e=>cambiar({minutos_cierre:Number(e.target.value)})}/></label></fieldset>
    <div className="rotacion-listas">{listado('frecuencia_ids','Posiciones de frecuencia',datos.filas.filter(f=>f.tipo==='FRECUENCIA'&&f.autorizada&&f.activa).map(f=>({id:f.id,nombre:`${f.codigo} · ${f.ruta} · ${f.salida}`})))}{listado('bus_ids','Orden inicial de buses',datos.buses.map(b=>({id:b.id,nombre:`Bus ${b.numero_unidad} · ${b.placa}${b.estado==='ACTIVO'?'':` · ${b.estado}`}`})))}</div>
    <p>{Math.max(0,form.bus_ids.length-form.frecuencia_ids.length)} posiciones de parada. La rotación avanza por día calendario aunque una frecuencia no opere. Para sustituir una celda, puedes dejar un bus de reserva fuera del orden inicial.</p>
    <button className="btn btn-oscuro" disabled={ocupado||!form.frecuencia_ids.length||form.bus_ids.length<form.frecuencia_ids.length} onClick={()=>calcular()}>{ocupado?'Calculando…':'Calcular propuesta'}</button>
    {error&&<p role="alert" className="auth-aviso">{error}</p>}
    {respuesta&&<><p role="status"><strong>Propuesta sin publicar.</strong> {respuesta.conflictos} celdas con conflicto. Recalcular descarta las sustituciones actuales.</p><div className="hoja-matriz" role="region" aria-label="Propuesta diagonal editable" tabIndex={0}><table><caption>{datos.grupo.nombre} · Propuesta</caption><thead><tr><th scope="col">Posición</th>{respuesta.fechas.map(d=><th key={d} scope="col">{d.slice(8)}/{d.slice(5,7)}/{d.slice(0,4)}</th>)}</tr></thead><tbody>{form.bus_ids.map((_,p)=><tr key={p}><th scope="row">{respuesta.celdas.find(c=>c.posicion===p)?.nombre}</th>{respuesta.fechas.map(d=>{
      const c=respuesta.celdas.find(c=>c.fecha===d&&c.posicion===p)
      return <td key={d}><div className={`hoja-bus ${c.estado==='CONFLICTO'?'rotacion-conflicto':''}`}><strong>{c.estado==='CONFLICTO'?'Sin asignar':`Bus ${c.unidad}`}</strong>{c.estado==='CONFLICTO'&&<small>Previsto: Bus {c.unidad}</small>}<small>{c.placa}</small>{c.salida&&<small>{hora(c.salida)} → {hora(c.llegada)}</small>}<small>{c.estado.replaceAll('_',' ').toLowerCase()}</small>{c.motivos.map(m=><small key={m}>{m}</small>)}{c.sustitucion&&<small>Sustituido: {c.sustitucion.motivo}</small>}<button className="btn btn-claro" disabled={ocupado} onClick={()=>setEditar({fecha:d,posicion:p,bus_id:c.bus_id,motivo:c.sustitucion?.motivo||''})}>Sustituir bus</button></div></td>
    })}</tr>)}</tbody></table></div><p className="hoja-ayuda">Cerrar descarta esta propuesta. El guardado y la publicación se incorporan en CC-07.</p></>}
    {editar&&<Dialogo panelProps={{'aria-labelledby':'sustituir-bus-titulo'}}><h3 id="sustituir-bus-titulo">Sustituir bus · {editar.fecha}</h3><form onSubmit={e=>{e.preventDefault();calcular([...sustituciones.filter(s=>s.fecha!==editar.fecha||s.posicion!==editar.posicion),editar],respuesta.version)}}><fieldset disabled={ocupado}><label>Bus del grupo<select required value={editar.bus_id} onChange={e=>setEditar({...editar,bus_id:e.target.value})}>{datos.buses.map(b=><option key={b.id} value={b.id}>Bus {b.numero_unidad} · {b.placa}</option>)}</select></label><label>Motivo<textarea required minLength={5} maxLength={300} value={editar.motivo} onChange={e=>setEditar({...editar,motivo:e.target.value})}/></label></fieldset>{error&&<p role="alert">{error}</p>}<footer className="modal-footer"><button type="button" className="btn btn-claro" disabled={ocupado} onClick={()=>setEditar(null)}>Cancelar</button><button className="btn btn-oscuro" disabled={ocupado}>Validar sustitución</button></footer></form></Dialogo>}
  </section>
}
