import { useEffect, useRef, useState } from 'react'

async function pedir(ruta,opciones={}) {
  const r=await fetch('/api/publicidad'+ruta,{credentials:'include',...opciones});const b=await r.json()
  if(!r.ok)throw new Error(b.error||'No se pudo consultar la publicidad')
  return b.datos
}
export default function FrecuenciasPatrocinadas() {
  const [datos,setDatos]=useState(null),[error,setError]=useState(''),[version,setVersion]=useState(0),[busqueda,setBusqueda]=useState(''),[ocupado,setOcupado]=useState(false),[mensaje,setMensaje]=useState('')
  const escritura=useRef(null)
  useEffect(()=>()=>escritura.current?.abort(),[])
  useEffect(()=>{
    const c=new AbortController();setError('');setDatos(null)
    pedir('/selecciones',{signal:c.signal}).then(d=>{if(!c.signal.aborted)setDatos(d)}).catch(e=>{if(!c.signal.aborted)setError(e.message)})
    return()=>c.abort()
  },[version])
  async function seleccionar(f) {
    if(ocupado)return
    setOcupado(true);setError('');setMensaje('');const c=new AbortController();escritura.current=c
    try{
      const d=await pedir(`/selecciones/${f.id}`,{method:'PUT',signal:c.signal,headers:{'Content-Type':'application/json'},body:JSON.stringify({seleccionada:!f.seleccionada})})
      if(!c.signal.aborted){setDatos(d);setMensaje(f.seleccionada?'Selección manual retirada.':'Frecuencia seleccionada.')}
    }catch(e){if(!c.signal.aborted)setError(e.message)}finally{if(!c.signal.aborted)setOcupado(false)}
  }
  const permiso=datos?.permiso,todas=permiso?.modalidad==='TODAS'
  const disponibles=permiso&&!todas?Math.max(0,permiso.cupo-datos.seleccionadas):0
  const lista=datos?.frecuencias.filter(f=>`${f.codigo} ${f.ruta} ${f.salida}`.toLocaleLowerCase('es').includes(busqueda.toLocaleLowerCase('es')))??[]
  return <section><h2>Frecuencias patrocinadas</h2><p>Selecciona las frecuencias de tu cooperativa que quieres destacar.</p>
    <div className="acciones"><label>Buscar frecuencia<input type="search" placeholder="Código o ruta…" value={busqueda} onChange={e=>setBusqueda(e.target.value)}/></label><button className="btn btn-claro" disabled={ocupado} onClick={()=>setVersion(v=>v+1)}>Actualizar</button></div>
    {error&&<p className="auth-aviso" role="alert">{error}</p>}{mensaje&&<p role="status">{mensaje}</p>}
    {!datos&&!error&&<p role="status">Cargando frecuencias y cupos…</p>}
    {datos&&<><div className="resumen-panel"><span><strong>{datos.publicitadas}</strong> publicitadas ahora</span><span><strong>{datos.seleccionadas}</strong> selecciones manuales</span><span>{todas?'Todas las activas · inclusión automática':`${disponibles} cupos disponibles de ${permiso?.cupo??0}`}</span></div>
      <div className="panel"><strong>{!permiso?'Sin contrato publicitario':permiso.vigente?'Publicidad vigente':'Publicidad sin vigencia efectiva'}</strong>{permiso&&<p>Modalidad: {permiso.modalidad.toLowerCase()} · Vigencia: {permiso.desde} al {permiso.hasta} · {permiso.habilitada?'Habilitada':'Deshabilitada'}</p>}<p>El administrador configura el contrato y los cupos.</p>{todas?<p>Todas las frecuencias activas se incluyen automáticamente, también las nuevas. Retirar una selección manual no retira su exposición en esta modalidad; permite regularizar la selección para volver a Limitada.</p>:<p>Las selecciones se conservan cuando vence o se deshabilita el permiso. Puedes retirarlas; añadir requiere publicidad vigente.</p>}</div>
      <div className="tabla-wrap"><table><caption>Publicidad de {datos.cooperativa.nombre_comercial}</caption><thead><tr><th scope="col">Frecuencia</th><th scope="col">Salida</th><th scope="col">Estado</th><th scope="col">Exposición actual</th><th scope="col">Selección manual</th></tr></thead><tbody>
      {!lista.length&&<tr><td colSpan={5}>{datos.frecuencias.length?'No hay coincidencias.':'Primero registra una frecuencia en Rutas y frecuencias.'}</td></tr>}
      {lista.map(f=><tr key={f.id}><th scope="row">{f.codigo}<small style={{display:'block'}}>{f.ruta}</small></th><td>{f.salida}</td><td>{f.activa?'Activa':'Inactiva'}</td><td>{f.publicitada?'Publicitada':'Sin exposición'}</td><td><label><input type="checkbox" checked={f.seleccionada} disabled={ocupado||(!f.seleccionada&&(!permiso?.vigente||todas||!f.activa||!disponibles))} onChange={()=>seleccionar(f)}/><span className="solo-lectores">Selección manual de {f.codigo}, {f.ruta}</span>{f.seleccionada?' Seleccionada':todas?' Automática':' Seleccionar'}</label></td></tr>)}
      </tbody></table></div></>}
  </section>
}
