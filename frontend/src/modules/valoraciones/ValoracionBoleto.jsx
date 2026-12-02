import { useEffect, useState } from "react";
import { ampliacionApi } from "../../services/ampliacionApi";
import "./valoraciones.css";
export default function ValoracionBoleto({ boletoId }) {
  const [datos, setDatos] = useState(null),
    [form, setForm] = useState({ puntuacion: 0, comentario: "", version: 0 }),
    [error, setError] = useState(""),
    [mensaje, setMensaje] = useState(""),
    [ocupado, setOcupado] = useState(false),
    [recarga, setRecarga] = useState(0);
  function recibir(d) {
    setDatos(d);
    setForm(d.valoracion || { puntuacion: 0, comentario: "", version: 0 });
  }
  useEffect(() => {
    const c = new AbortController();
    setDatos(null);
    setError("");
    setMensaje("");
    ampliacionApi(
      `/valoraciones/boletos/${boletoId}`,
      "GET",
      undefined,
      c.signal,
    )
      .then((d) => {
        if (!c.signal.aborted) recibir(d);
      })
      .catch((e) => {
        if (!c.signal.aborted) setError(e.message);
      });
    return () => c.abort();
  }, [boletoId, recarga]);
  async function guardar(e) {
    e.preventDefault();
    if (ocupado) return;
    setOcupado(true);
    setError("");
    setMensaje("");
    try {
      recibir(
        await ampliacionApi(`/valoraciones/boletos/${boletoId}`, "PUT", {
          puntuacion: Number(form.puntuacion),
          comentario: form.comentario,
          version: form.version,
        }),
      );
      setMensaje(
        "Tu valoración se guardó. Gracias por compartir tu experiencia.",
      );
    } catch (e) {
      setError(e.message);
    } finally {
      setOcupado(false);
    }
  }
  return (
    <section className="panel i3-ampliacion i3-valoracion">
      <h3>Tu experiencia del viaje</h3>
      {error && (
        <p role="alert" className="i3-error">
          {error}{" "}
          <button
            type="button"
            className="btn-link"
            disabled={ocupado}
            onClick={() => setRecarga((n) => n + 1)}
          >
            Recargar valoración
          </button>
        </p>
      )}
      {mensaje && (
        <p role="status" className="i3-exito">
          {mensaje}
        </p>
      )}
      {!datos && !error && <p>Cargando valoración…</p>}
      {datos && (
        <>
          {!datos.puedeValorar && (
            <p className="i3-aviso">
              {datos.motivo}
              {datos.finalizaEn && (
                <small>
                  {" "}
                  Llegada final prevista:{" "}
                  {new Date(datos.finalizaEn).toLocaleString("es-EC")}.
                </small>
              )}
            </p>
          )}
          {datos.valoracion?.oculta && (
            <p className="i3-aviso">
              Tu valoración está oculta por moderación.{" "}
              {datos.valoracion.motivo_moderacion} Editarla no cambia esa
              decisión.
            </p>
          )}
          {(datos.puedeValorar || datos.valoracion) && (
            <form onSubmit={guardar}>
              <fieldset
                disabled={ocupado || !datos.puedeValorar}
                className="i3-campos"
              >
                <label>
                  Puntuación
                  <select
                    required
                    value={form.puntuacion || ""}
                    onChange={(e) =>
                      setForm({ ...form, puntuacion: Number(e.target.value) })
                    }
                  >
                    <option value="">Selecciona</option>
                    {[1, 2, 3, 4, 5].map((n) => (
                      <option key={n} value={n}>
                        {"★".repeat(n)} · {n} de 5
                      </option>
                    ))}
                  </select>
                </label>
                <label>
                  Comentario (opcional)
                  <textarea
                    rows={3}
                    maxLength={1000}
                    value={form.comentario}
                    onChange={(e) =>
                      setForm({ ...form, comentario: e.target.value })
                    }
                  />
                  <small>{form.comentario.length}/1000</small>
                </label>
              </fieldset>
              <p className="muted">
                Se permite una valoración por boleto. Puedes editar la tuya; no
                incluyas documentos, correos ni otros datos personales.
              </p>
              <button
                className="btn btn-oscuro"
                disabled={ocupado || !datos.puedeValorar}
              >
                {ocupado
                  ? "Guardando…"
                  : form.version
                    ? "Actualizar valoración"
                    : "Guardar valoración"}
              </button>
            </form>
          )}
        </>
      )}
    </section>
  );
}
