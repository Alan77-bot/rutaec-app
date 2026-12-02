import { useEffect, useState } from 'react'
import { usePersonalizacion } from '../context/PersonalizacionContext'
import { obtenerCooperativas } from '../modules/cooperativas/services/cooperativas.service'
import Icon from './Icon'

// Filtro opcional de cooperativa (CC-11). La búsqueda empieza por origen, destino y
// fecha; elegir una cooperativa solo acota los resultados y siempre se puede volver
// a "Todas" para comparar.
export default function FiltroCooperativa({ className = '', conIcono = false }) {
  const { cooperativaId, seleccionarCooperativa } = usePersonalizacion()
  const [lista, setLista] = useState([])
  const [error, setError] = useState(false)

  useEffect(() => {
    let vigente = true
    obtenerCooperativas()
      .then(datos => { if (vigente) setLista(datos.filter(c => c.activa)) })
      .catch(() => { if (vigente) setError(true) })
    return () => { vigente = false }
  }, [])

  return (
    <label className={className}>
      <span>{conIcono && <Icon n="bus" size={14} />} Cooperativa</span>
      <select aria-label="Cooperativa (opcional)" value={cooperativaId || ''} onChange={e => seleccionarCooperativa(e.target.value)}>
        <option value="">Todas (opcional)</option>
        {cooperativaId && !lista.some(c => c.id === cooperativaId) && <option value={cooperativaId}>Cooperativa seleccionada</option>}
        {lista.map(c => <option key={c.id} value={c.id}>{c.nombre_comercial}</option>)}
      </select>
      {error && <small role="status">No se pudo cargar la lista; se muestran todas.</small>}
    </label>
  )
}
