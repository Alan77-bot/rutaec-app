import "./personal-bus.css";
import { useState } from "react";

const normalizar = (texto) =>
  String(texto || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLocaleLowerCase("es")
    .trim();

export default function SelectorPersonalBus({
  rol,
  integrantes,
  seleccionados,
  busId,
  guardando,
  onSeleccionar,
}) {
  const [busqueda, setBusqueda] = useState("");
  const titulo = rol === "CHOFER" ? "Choferes" : "Ayudantes";
  const consulta = normalizar(busqueda);
  const personas = integrantes.filter((p) => p.rol === rol);
  const elegidos = personas.filter((p) => seleccionados.includes(p.id));
  const visibles = personas.filter((p) =>
    normalizar(`${p.nombres} ${p.apellidos}`).includes(consulta),
  );

  function estado(persona) {
    if (persona.inhabilitado) return "Cuenta no habilitada";
    if (persona.bus_id && persona.bus_id !== busId)
      return `Asignado al bus ${persona.numero_unidad || "de otra unidad"}`;
    return seleccionados.includes(persona.id) ? "Seleccionado" : "Disponible";
  }

  return (
    <section
      className="bus-personal-selector"
      aria-labelledby={`bus-personal-titulo-${rol}`}
    >
      <header className="bus-personal-selector-cab">
        <h4 id={`bus-personal-titulo-${rol}`}>{titulo}</h4>
        <span>{elegidos.length} seleccionado(s)</span>
      </header>
      <div className="bus-personal-elegidos" aria-label={`${titulo} seleccionados`}>
        {elegidos.length ? (
          elegidos.map((p) => (
            <span className="bus-personal-etiqueta" key={p.id}>
              <span>{p.nombres} {p.apellidos}</span>
              <button
                type="button"
                disabled={guardando}
                aria-label={`Quitar a ${p.nombres} ${p.apellidos}`}
                onClick={() => onSeleccionar(p.id, false)}
              >
                ×
              </button>
            </span>
          ))
        ) : (
          <span className="ff-muted">Sin personal seleccionado.</span>
        )}
      </div>
      <label className="bus-personal-busqueda">
        Buscar {titulo.toLocaleLowerCase("es")}
        <input
          type="search"
          placeholder="Escribe un nombre o apellido"
          value={busqueda}
          disabled={guardando}
          onChange={(e) => setBusqueda(e.target.value)}
          aria-controls={`bus-personal-tabla-${rol}`}
        />
      </label>
      <div
        className="bus-personal-tabla-scroll"
        role="region"
        aria-label={`Lista de ${titulo.toLocaleLowerCase("es")}`}
        tabIndex={0}
      >
        <table className="bus-personal-tabla" id={`bus-personal-tabla-${rol}`}>
          <caption className="bus-personal-solo-lector">
            {titulo}: selección y disponibilidad para este bus
          </caption>
          <thead>
            <tr>
              <th scope="col" className="bus-personal-check-col">
                <span className="bus-personal-solo-lector">Seleccionar</span>
              </th>
              <th scope="col">Nombre</th>
              <th scope="col" className="bus-personal-estado-col">Disponibilidad</th>
            </tr>
          </thead>
          <tbody>
            {visibles.map((p) => {
              const elegido = seleccionados.includes(p.id);
              const ocupado = !!p.bus_id && p.bus_id !== busId;
              const bloqueado = guardando || ocupado || (p.inhabilitado && !elegido);
              return (
                <tr key={p.id} data-seleccionado={elegido}>
                  <td className="bus-personal-check-col">
                    <input
                      type="checkbox"
                      checked={elegido}
                      disabled={bloqueado}
                      aria-label={`Seleccionar a ${p.nombres} ${p.apellidos}`}
                      aria-describedby={`bus-personal-estado-${rol}-${p.id}`}
                      onChange={(e) => onSeleccionar(p.id, e.target.checked)}
                    />
                  </td>
                  <td>{p.nombres} {p.apellidos}</td>
                  <td id={`bus-personal-estado-${rol}-${p.id}`}>
                    <span className={ocupado || p.inhabilitado ? "bus-personal-no-disponible" : "bus-personal-disponible"}>
                      {estado(p)}
                    </span>
                  </td>
                </tr>
              );
            })}
            {!visibles.length && (
              <tr>
                <td colSpan={3} className="bus-personal-vacio">
                  {personas.length
                    ? "No hay coincidencias con esa búsqueda."
                    : `No hay ${titulo.toLocaleLowerCase("es")} habilitados en esta cooperativa.`}
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
      <p className="bus-personal-ayuda" aria-live="polite">
        {visibles.length} de {personas.length} personas.
      </p>
      {personas.some((p) => p.bus_id && p.bus_id !== busId) && (
        <p className="bus-personal-ayuda">
          Para trasladar personal de otro bus, retíralo primero de su unidad actual.
        </p>
      )}
    </section>
  );
}
