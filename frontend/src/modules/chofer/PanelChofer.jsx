import { Link } from 'react-router-dom'
import { useApp } from '../../context/AppContext'
import { usePersonalizacion } from '../../context/PersonalizacionContext'
import Icon from '../../components/Icon'
import './PanelChofer.css'

const ZONA = 'America/Guayaquil'

function saludo(fecha = new Date()) {
  const h = Number(new Intl.DateTimeFormat('en-US', { timeZone: ZONA, hour: 'numeric', hour12: false }).format(fecha))
  return h < 12 ? 'Buenos días' : h < 19 ? 'Buenas tardes' : 'Buenas noches'
}

const hoy = () => new Date().toLocaleDateString('es-EC', { timeZone: ZONA, weekday: 'long', day: 'numeric', month: 'long' })

// Panel inicial del chofer. Sus viajes asignados (CH-01) y el escáner de abordaje (CH-04)
// se conectan aquí cuando estén integrados; mientras tanto muestra un estado vacío útil.
export default function PanelChofer() {
  const { sesion } = useApp()
  const { cooperativa } = usePersonalizacion()
  const nombre = sesion?.nombre?.split(' ')[0] ?? ''
  const fecha = hoy()

  return (
    <div className="pch">
      <section className="pch-hero">
        <div>
          <span className="pch-etiqueta"><Icon n="bus" size={16} /> Personal del bus</span>
          <h1>{saludo()}{nombre && `, ${nombre}`}</h1>
          <p><span className="pch-capital">{fecha}</span>{cooperativa?.nombre && <> · {cooperativa.nombre}</>}</p>
        </div>
        <div className="pch-hero-icono" aria-hidden="true"><Icon n="ticket" size={44} /></div>
      </section>

      <div className="pch-rejilla">
        <section className="pch-tarjeta pch-viajes" aria-labelledby="pch-viajes-titulo">
          <header>
            <span className="pch-icono"><Icon n="calendar" /></span>
            <h2 id="pch-viajes-titulo">Tus viajes asignados</h2>
          </header>
          <div className="pch-vacio">
            <img src="/img/bus-normal.jpg" alt="" aria-hidden="true" />
            <h3>Todavía no tienes viajes asignados</h3>
            <p>Cuando tu cooperativa te asigne un viaje, aparecerá aquí con su horario y podrás validar los boletos de sus pasajeros.</p>
          </div>
        </section>

        <section className="pch-tarjeta" aria-labelledby="pch-cuenta-titulo">
          <header>
            <span className="pch-icono"><Icon n="user" /></span>
            <h2 id="pch-cuenta-titulo">Tu cuenta</h2>
          </header>
          <dl className="pch-datos">
            <div><dt>Nombre</dt><dd>{sesion?.nombre}</dd></div>
            <div><dt>Correo</dt><dd>{sesion?.correo}</dd></div>
            <div><dt>Cooperativa</dt><dd>{cooperativa?.nombre ?? '—'}</dd></div>
          </dl>
          <Link to="/perfil" className="btn btn-claro pch-boton"><Icon n="lock" size={18} /> Mi perfil y contraseña</Link>
        </section>

        <section className="pch-tarjeta" aria-labelledby="pch-pasos-titulo">
          <header>
            <span className="pch-icono"><Icon n="qr" /></span>
            <h2 id="pch-pasos-titulo">Cómo validar un boleto</h2>
          </header>
          <ol className="pch-pasos">
            <li><b>1</b><span>Abre el viaje que te asignaron.</span></li>
            <li><b>2</b><span>Escanea el QR del boleto o escribe su código de 8 caracteres.</span></li>
            <li><b>3</b><span>Si es válido, el pasajero queda registrado a bordo; cada boleto sirve una sola vez.</span></li>
          </ol>
          <p className="pch-nota"><Icon n="shield" size={16} /> Tu cuenta solo puede ver tus viajes y tu perfil.</p>
        </section>
      </div>
    </div>
  )
}
