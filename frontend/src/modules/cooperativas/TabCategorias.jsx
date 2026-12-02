import { useEffect, useState } from "react";
import { flota } from "./services/flota.service";
import "./categorias-asiento.css";
const vacio = {
  codigo: "",
  nombre: "",
  color: "#1d3f68",
  activa: true,
  condiciones: "",
};
export default function TabCategorias() {
  const [lista, setLista] = useState([]),
    [form, setForm] = useState(vacio),
    [edicion, setEdicion] = useState(false),
    [error, setError] = useState(""),
    [mensaje, setMensaje] = useState(""),
    [ocupado, setOcupado] = useState(false);
  useEffect(() => {
    const c = new AbortController();
    flota("/categorias", "GET", undefined, c.signal)
      .then(setLista)
      .catch((e) => {
        if (!c.signal.aborted) setError(e.message);
      });
    return () => c.abort();
  }, []);
  async function guardar(e) {
    e.preventDefault();
    if (ocupado) return;
    setOcupado(true);
    setError("");
    setMensaje("");
    try {
      await flota(
        "/categorias" + (edicion ? "/" + encodeURIComponent(form.codigo) : ""),
        edicion ? "PUT" : "POST",
        form,
      );
      setLista(await flota("/categorias"));
      setForm(vacio);
      setEdicion(false);
      setMensaje(
        "Categoría guardada. Las ventas y viajes existentes conservan sus datos.",
      );
    } catch (e) {
      setError(e.message);
    } finally {
      setOcupado(false);
    }
  }
  return (
    <section className="flota-flex">
      <h2>Categorías de asiento</h2>
      <p>
        Gestiona los tipos de asiento de tu cooperativa. El código se genera
        automáticamente y se conserva para relacionarlo con tarifas; el nombre y
        color son editables.
      </p>
      {error && <p role="alert">{error}</p>}
      {mensaje && <p role="status">{mensaje}</p>}
      <form className="ff-card ff-form" onSubmit={guardar}>
        <label>
          Código automático
          <input
            readOnly
            value={edicion ? form.codigo : "Se asigna al crear la categoría"}
          />
        </label>
        <label>
          Nombre
          <input
            required
            maxLength={60}
            disabled={ocupado}
            value={form.nombre}
            onChange={(e) => setForm({ ...form, nombre: e.target.value })}
          />
        </label>
        <label>
          Color
          <input
            type="color"
            disabled={ocupado}
            value={form.color}
            onChange={(e) => setForm({ ...form, color: e.target.value })}
          />
        </label>
        <label className="ff-check">
          <input
            type="checkbox"
            disabled={ocupado}
            checked={form.activa}
            onChange={(e) => setForm({ ...form, activa: e.target.checked })}
          />
          Activa
        </label>
        <label>
          Condiciones de la categoría (opcional)
          <textarea
            maxLength={2000}
            rows={3}
            disabled={ocupado}
            value={form.condiciones || ""}
            onChange={(e) => setForm({ ...form, condiciones: e.target.value })}
            placeholder="Características o condiciones que verá el pasajero"
          />
        </label>
        <div className="ff-actions">
          <button disabled={ocupado} className="btn btn-oscuro">
            {ocupado
              ? "Guardando…"
              : edicion
                ? "Guardar cambios"
                : "Crear categoría"}
          </button>
          {edicion && (
            <button
              type="button"
              disabled={ocupado}
              className="btn"
              onClick={() => {
                setEdicion(false);
                setForm(vacio);
              }}
            >
              Cancelar edición
            </button>
          )}
        </div>
      </form>
      <div className="ff-list">
        {lista.map((c) => (
          <article key={c.codigo} className="ff-card">
            <h3>
              <span className="ff-color" style={{ background: c.color }} />
              {c.nombre}
            </h3>
            <p>
              {c.codigo} · {c.activa ? "Activa" : "Inactiva"}
            </p>
            {c.condiciones && <p>{c.condiciones}</p>}
            <button
              type="button"
              disabled={ocupado}
              className="btn"
              onClick={() => {
                setForm(c);
                setEdicion(true);
                setError("");
                setMensaje("");
              }}
            >
              Editar {c.nombre}
            </button>
          </article>
        ))}
      </div>
      <p>
        Para desactivar una categoría, reemplázala primero en los asientos de la
        flota. No se eliminan categorías ni se modifican los boletos anteriores.
      </p>
    </section>
  );
}
