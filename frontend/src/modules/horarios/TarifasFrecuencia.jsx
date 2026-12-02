import { useEffect, useState } from 'react'
import Dialogo from '../../components/ui/Dialogo'
async function pedir(id, opciones={}) {
  const r=await fetch('/api/horarios/tarifas/'+id,{credentials:'include',...opciones})
  const b=await r.json(); if(!r.ok) throw new Error(b.error||'No se pudieron consultar las tarifas'); return b.datos
}
export default function TarifasFrecuencia({frecuencia,onCerrar}) {
  const [datos,setDatos]=useState(null),[form,setForm]=useState(null),[error,setError]=useState(''),[guardando,setGuardando]=useState(false),[mensaje,setMensaje]=useState('')
  function cargar(d) {
    setDatos(d); setForm({base:d.config?.base??'',version:d.config?.version??0,fuente_normativa:d.config?.fuente_normativa??'',
      tramos:Object.fromEntries(d.tramos.map(t=>[t.clave,d.config?.tramos[t.clave]??(t.completo?'1':'')])),
      porcentajes:Object.fromEntries(d.categorias.map(c=>[c.codigo,d.config?.porcentajes[c.codigo]??''])),
    })
  }
  useEffect(()=>{const c=new AbortController(); pedir(frecuencia.id,{signal:c.signal}).then(cargar).catch(e=>{if(!c.signal.aborted)setError(e.message)});return()=>c.abort()},[frecuencia.id])
  async function guardar(e) {
    e.preventDefault();if(guardando||!form)return;setGuardando(true);setError('');setMensaje('')
    try {const d=await pedir(frecuencia.id,{method:'PUT',headers:{'Content-Type':'application/json'},body:JSON.stringify(form)});cargar(d);setMensaje('Tarifas guardadas. Se aplicarán a los viajes nuevos; los existentes conservan su precio.')}catch(e){setError(e.message)}finally{setGuardando(false)}
  }
  return <Dialogo panelProps={{'aria-labelledby':'tarifas-frecuencia-titulo'}}><header className="modal-header"><div><h2 id="tarifas-frecuencia-titulo">Tarifas · {frecuencia.codigo}</h2><p>{frecuencia.ruta}</p></div><button aria-label="Cerrar" disabled={guardando} onClick={onCerrar}>×</button></header>
    {error&&<p role="alert" className="auth-aviso">{error}</p>}{mensaje&&<p role="status">{mensaje}</p>}
    {!form&&!error&&<p role="status">Cargando configuración…</p>}
    {form&&<form onSubmit={guardar}><fieldset className="rutas-formulario" disabled={guardando}>
      <label>Precio base del recorrido completo (USD)<input required type="number" min="0.001" max="999999999.999" step="0.001" value={form.base} onChange={e=>setForm({...form,base:e.target.value})}/></label>
      <label>Fuente o autorización de tarifas<input required minLength={3} maxLength={200} value={form.fuente_normativa} onChange={e=>setForm({...form,fuente_normativa:e.target.value})}/></label>
      <h3>Factores por tramo</h3><p>El recorrido completo equivale a 1. Define explícitamente la proporción de cada tramo; no se calcula a partir de los minutos.</p>
      {datos.tramos.map(t=><label key={t.clave}>{t.nombre}{t.completo?' · completo':''}<input required type="number" min="0.0001" max="1" step="0.0001" readOnly={t.completo} value={form.tramos[t.clave]} onChange={e=>setForm({...form,tramos:{...form.tramos,[t.clave]:e.target.value}})}/></label>)}
      <h3>Incremento por categoría</h3><p>Configura cada porcentaje. Un valor de 0 mantiene el precio base del tramo.</p>
      {!datos.categorias.length&&<p role="status">Primero registra una categoría activa de asiento.</p>}
      {datos.categorias.map(c=><label key={c.codigo}>{c.nombre} (%)<input required type="number" min="0" max="1000" step="0.0001" value={form.porcentajes[c.codigo]} onChange={e=>setForm({...form,porcentajes:{...form.porcentajes,[c.codigo]:e.target.value}})}/></label>)}
      <p>Precio = base × factor × (1 + porcentaje / 100). Redondeo final a 2 decimales. Los descuentos aprobados se aplican después, por boleto.</p>
      {!!datos.calculos.length&&<details><summary>Ver importes guardados · versión {datos.config?.version}</summary><p>Este desglose corresponde a la última configuración guardada.</p><div className="tabla-wrap"><table className="tabla"><thead><tr><th>Tramo</th><th>Categoría</th><th>USD</th></tr></thead><tbody>{datos.calculos.map((c,i)=><tr key={i}><td>{c.tramo}</td><td>{c.categoria}</td><td>{c.importe}</td></tr>)}</tbody></table></div></details>}
    </fieldset><footer className="modal-footer"><button type="button" className="btn btn-claro" disabled={guardando} onClick={onCerrar}>Cerrar</button><button className="btn btn-oscuro" disabled={guardando||!datos.categorias.length||!datos.tramos.length}>{guardando?'Guardando…':'Guardar tarifas'}</button></footer></form>}
  </Dialogo>
}
