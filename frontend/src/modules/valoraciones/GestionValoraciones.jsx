import { useEffect, useState } from "react";
import { ampliacionApi } from "../../services/ampliacionApi";
import "./valoraciones.css";
export default function GestionValoraciones() {
  const [datos, setDatos] = useState(null),
    [pagina, setPagina] = useState(1),
    [estado, setEstado] = useState("todas"),
    [recarga, setRecarga] = useState(0),
    [error, setError] = useState(""),
    [cargando, setCargando] = useState(false),
    [ocupado, setOcupado] = useState(false),
    [edicion, setEdicion] = useState(null),
    [motivo, setMotivo] = useState("");
  useEffect(() => {
    const c = new AbortController();
    setCargando(true);
    setError("");
    setEdicion(null);
    ampliacionApi(
      "/valoraciones/gestion?" +
        new URLSearchParams({ pagina: String(pagina), estado }),
      "GET",
      undefined,
      c.signal,
    )
      .then((d) => {
        if (!c.signal.aborted) setDatos(d);
      })
      .catch((e) => {
        if (!c.signal.aborted) setError(e.message);
      })
      .finally(() => {
        if (!c.signal.aborted) setCargando(false);
      });
    return () => c.abort();
  }, [pagina, estado, recarga]);
  async function guardar(e) {
    e.preventDefault();
    if (ocupado) return;
    setOcupado(true);
    setError("");
    try {
      await ampliacionApi(`/valoraciones/gestion/${edicion.id}`, "PATCH", {
        oculta: !edicion.oculta,
        motivo,
        version: edicion.version,
      });
      setEdicion(null);
      setRecarga((n) => n + 1);
    } catch (e) {
      setError(e.message);
    } finally {
      setOcupado(false);
    }
  }
  return (
    <section className="panel i3-ampliacion">
      <h3>Opiniones de viajes</h3>
      <p>
        Ocultar una opinión no cambia su puntuación, su contenido ni el boleto.
        Toda moderación conserva un motivo.
      </p>
      <div className="i3-acciones">
        <label>
          Mostrar
          <select
            disabled={ocupado}
            value={estado}
            onChange={(e) => {
              setEstado(e.target.value);
              setPagina(1);
            }}
          >
            <option value="todas">Todas</option>
            <option value="visibles">No ocultas</option>
            <option value="ocultas">Ocultas</option>
          </select>
        </label>
        <button
          className="btn btn-claro"
          disabled={ocupado || cargando}
          onClick={() => setRecarga((n) => n + 1)}
        >
          Actualizar
        </button>
      </div>
      {error && (
        <p role="alert" className="i3-error">
          {error}
        </p>
      )}
      {cargando && <p>Cargando opiniones…</p>}
      {!cargando && datos && (
        <>
          {!datos.filas.length && <p>No hay opiniones en esta página.</p>}
          {datos.filas.map((x) => (
            <article key={x.id} className="i3-opinion">
              <b>
                {"★".repeat(x.puntuacion)} · {x.nombre_comercial}
              </b>
              <p className="i3-comentario">
                {x.comentario || "Sin comentario."}
              </p>
              <small>
                {new Date(x.creada_en).toLocaleString("es-EC")} ·{" "}
                {x.oculta ? "Oculta" : "No oculta"}
                {!x.boleto_vigente
                  ? " · Boleto sin vigencia: excluida del resumen público"
                  : ""}
              </small>
              {x.motivo_moderacion && (
                <p>Motivo de moderación: {x.motivo_moderacion}</p>
              )}
              <div className="i3-acciones">
                <button
                  className="btn btn-claro"
                  disabled={ocupado}
                  onClick={() => {
                    setEdicion(x);
                    setMotivo("");
                  }}
                >
                  {x.oculta ? "Volver a mostrar" : "Ocultar"}
                </button>
              </div>
              {edicion?.id === x.id && (
                <form onSubmit={guardar}>
                  <label>
                    Motivo
                    <input
                      required
                      minLength={3}
                      maxLength={500}
                      value={motivo}
                      disabled={ocupado}
                      onChange={(e) => setMotivo(e.target.value)}
                    />
                  </label>
                  <div className="i3-acciones">
                    <button className="btn btn-oscuro" disabled={ocupado}>
                      {ocupado ? "Guardando…" : "Confirmar moderación"}
                    </button>
                    <button
                      type="button"
                      className="btn"
                      disabled={ocupado}
                      onClick={() => setEdicion(null)}
                    >
                      Cancelar
                    </button>
                  </div>
                </form>
              )}
            </article>
          ))}
          <div className="i3-acciones">
            <button
              className="btn"
              disabled={ocupado || pagina <= 1}
              onClick={() => setPagina((n) => n - 1)}
            >
              Anterior
            </button>
            <span>Página {pagina}</span>
            <button
              className="btn"
              disabled={ocupado || !datos.hayMas}
              onClick={() => setPagina((n) => n + 1)}
            >
              Siguiente
            </button>
          </div>
        </>
      )}
    </section>
  );
}
