import { useEffect, useState } from "react";
import Dialogo from "../../components/ui/Dialogo";
import { ampliacionApi } from "../../services/ampliacionApi";
import { hoy, addDays } from "../../data/fechas";
import "../../styles/ampliacion-i3.css";
export default function PublicidadCooperativa({ cooperativa, onClose }) {
  const [datos, setDatos] = useState(null),
    [historial, setHistorial] = useState([]),
    [form, setForm] = useState(null),
    [error, setError] = useState(""),
    [mensaje, setMensaje] = useState(""),
    [ocupado, setOcupado] = useState(false),
    [cargando, setCargando] = useState(true);
  const ruta = `/publicidad/cooperativas/${cooperativa.id}`;
  function recibir(d) {
    setDatos(d);
    setForm(
      d.permiso || {
        modalidad: "LIMITADA",
        cupo: 0,
        habilitada: false,
        desde: hoy(),
        hasta: addDays(hoy(), 30),
        version: 0,
      },
    );
  }
  useEffect(() => {
    const c = new AbortController();
    setCargando(true);
    Promise.all([
      ampliacionApi(ruta + "/cupo", "GET", undefined, c.signal),
      ampliacionApi(ruta + "/historial", "GET", undefined, c.signal),
    ])
      .then(([d, h]) => {
        if (!c.signal.aborted) {
          recibir(d);
          setHistorial(h);
        }
      })
      .catch((e) => {
        if (!c.signal.aborted) setError(e.message);
      })
      .finally(() => {
        if (!c.signal.aborted) setCargando(false);
      });
    return () => c.abort();
  }, [ruta]);
  async function guardar(e) {
    e.preventDefault();
    if (ocupado) return;
    setOcupado(true);
    setError("");
    setMensaje("");
    try {
      const d = await ampliacionApi(ruta + "/cupo", "PUT", {
        ...form,
        cupo: form.modalidad === "TODAS" ? 0 : Number(form.cupo),
      });
      recibir(d);
      setMensaje(
        "Cupos guardados. La selección de frecuencias corresponde al gerente.",
      );
      try {
        setHistorial(await ampliacionApi(ruta + "/historial"));
      } catch {
        setMensaje(
          "Cupos guardados. Cierra y vuelve a abrir para actualizar el historial.",
        );
      }
    } catch (e) {
      setError(e.message);
    } finally {
      setOcupado(false);
    }
  }
  return (
    <Dialogo
      panelProps={{
        className: "i3-ampliacion",
        "aria-labelledby": "i3-publicidad-titulo",
      }}
    >
      <header className="i3-cabecera">
        <div>
          <h2 id="i3-publicidad-titulo">
            Publicidad de {cooperativa.nombre_comercial}
          </h2>
          <p>
            Habilita los cupos pagados fuera de RutaEC. Aquí no se cobran pagos
            ni se eligen frecuencias.
          </p>
        </div>
        <button
          type="button"
          className="btn"
          aria-label="Cerrar publicidad"
          disabled={ocupado}
          onClick={onClose}
        >
          ×
        </button>
      </header>
      {error && (
        <p role="alert" className="i3-error">
          {error}
        </p>
      )}
      {mensaje && (
        <p role="status" className="i3-exito">
          {mensaje}
        </p>
      )}
      {cargando && <p>Cargando cupos…</p>}
      {form && !cargando && (
        <form onSubmit={guardar}>
          <fieldset disabled={ocupado} className="i3-campos">
            <label>
              Modalidad
              <select
                value={form.modalidad}
                onChange={(e) =>
                  setForm({ ...form, modalidad: e.target.value })
                }
              >
                <option value="LIMITADA">Cantidad limitada</option>
                <option value="TODAS">Todas las frecuencias</option>
              </select>
            </label>
            {form.modalidad === "LIMITADA" && (
              <label>
                Cupo de frecuencias
                <input
                  required
                  type="number"
                  min="0"
                  max="10000"
                  step="1"
                  value={form.cupo}
                  onChange={(e) => setForm({ ...form, cupo: e.target.value })}
                />
              </label>
            )}
            <label>
              Vigente desde
              <input
                required
                type="date"
                value={form.desde}
                onChange={(e) => setForm({ ...form, desde: e.target.value })}
              />
            </label>
            <label>
              Vigente hasta
              <input
                required
                type="date"
                min={form.desde}
                value={form.hasta}
                onChange={(e) => setForm({ ...form, hasta: e.target.value })}
              />
            </label>
            <label className="i3-check">
              <input
                type="checkbox"
                checked={form.habilitada}
                onChange={(e) =>
                  setForm({ ...form, habilitada: e.target.checked })
                }
              />
              Publicidad habilitada
            </label>
          </fieldset>
          <div className="i3-aviso">
            <p>
              <b>Selecciones manuales:</b> {datos.seleccionadas} ·{" "}
              <b>Frecuencias publicitadas actualmente:</b> {datos.publicitadas}
            </p>
            <p>
              {!datos.cooperativa.activa
                ? "La cooperativa está inactiva; su publicidad no se muestra."
                : datos.permiso?.vigente
                  ? "Permiso vigente."
                  : "Sin permiso vigente actualmente."}
            </p>
            <small>
              {form.modalidad === "TODAS"
                ? "Todas incluye automáticamente las frecuencias nuevas y activas de la cooperativa."
                : "Para reducir el cupo, el gerente debe retirar primero las selecciones sobrantes."}{" "}
              Las fechas son inclusivas en horario de Ecuador.
            </small>
          </div>
          <footer className="i3-acciones">
            <button
              type="button"
              className="btn btn-claro"
              disabled={ocupado}
              onClick={onClose}
            >
              Cerrar
            </button>
            <button className="btn btn-oscuro" disabled={ocupado}>
              {ocupado ? "Guardando…" : "Guardar cupos"}
            </button>
          </footer>
        </form>
      )}
      {!!historial.length && (
        <details className="i3-historial">
          <summary>Historial de los últimos cambios</summary>
          {historial.map((h) => (
            <p key={h.id}>
              {new Date(h.creado_en).toLocaleString("es-EC")} ·{" "}
              {h.nuevo.modalidad === "TODAS"
                ? "Todas"
                : `${h.nuevo.cupo} cupos`}{" "}
              · {h.nuevo.habilitada ? "Habilitada" : "Deshabilitada"} ·{" "}
              {h.nuevo.desde} a {h.nuevo.hasta}
            </p>
          ))}
        </details>
      )}
    </Dialogo>
  );
}
