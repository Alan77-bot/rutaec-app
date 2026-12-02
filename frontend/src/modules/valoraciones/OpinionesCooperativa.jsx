import { useEffect, useState } from "react";
import { ampliacionApi } from "../../services/ampliacionApi";
import "./valoraciones.css";
export default function OpinionesCooperativa({ cooperativaId }) {
  const [datos, setDatos] = useState(null),
    [error, setError] = useState(""),
    [recarga, setRecarga] = useState(0);
  useEffect(() => {
    const c = new AbortController();
    setDatos(null);
    setError("");
    ampliacionApi(
      `/valoraciones/cooperativas/${cooperativaId}`,
      "GET",
      undefined,
      c.signal,
    )
      .then((d) => {
        if (!c.signal.aborted) setDatos(d);
      })
      .catch((e) => {
        if (!c.signal.aborted) setError(e.message);
      });
    return () => c.abort();
  }, [cooperativaId, recarga]);
  return (
    <section className="i3-ampliacion i3-opiniones-publicas">
      <h4>Opiniones de pasajeros</h4>
      {error ? (
        <p>
          No se pudieron cargar las opiniones.{" "}
          <button className="btn-link" onClick={() => setRecarga((n) => n + 1)}>
            Reintentar
          </button>
        </p>
      ) : !datos ? (
        <p>Cargando opiniones…</p>
      ) : datos.total === 0 ? (
        <p>Aún no hay valoraciones de viajes realizados.</p>
      ) : (
        <>
          <p>
            <b>{Number(datos.promedio).toFixed(1)} / 5</b> · {datos.total}{" "}
            valoración(es) de compradores verificados
          </p>
          <details>
            <summary>Leer opiniones recientes</summary>
            {datos.comentarios.map((x) => (
              <article className="i3-opinion" key={x.id}>
                <b>{"★".repeat(x.puntuacion)}</b>
                <p className="i3-comentario">
                  {x.comentario || "Sin comentario."}
                </p>
                <small>
                  Compra verificada ·{" "}
                  {new Date(x.creada_en).toLocaleDateString("es-EC")}
                </small>
              </article>
            ))}
          </details>
        </>
      )}
    </section>
  );
}
