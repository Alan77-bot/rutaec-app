import { useEffect, useState } from "react";
import { busesService } from "./services/buses.service";
import { flota } from "./services/flota.service";
import { generarAsientos } from "./asientos.distribucion";
import { inferirPlano, validarBorrador, editarCelda } from "./plano.flexible";
import "./flota-flexible.css";
const tipos = {
  VACIO: "Vacío",
  ESCALERA: "Escalera",
  BANO: "Baño",
  PUERTA: "Puerta",
};
const key = (a) => `${a.piso}-${a.fila}-${a.columna}`;
export default function TabAsientos() {
  const [buses, setBuses] = useState([]),
    [busId, setBusId] = useState(""),
    [datos, setDatos] = useState(null),
    [asientos, setAsientos] = useState([]),
    [planos, setPlanos] = useState([]),
    [categorias, setCategorias] = useState([]),
    [piso, setPiso] = useState(1),
    [version, setVersion] = useState(0),
    [herramienta, setHerramienta] = useState("editar"),
    [seleccion, setSeleccion] = useState(null),
    [atributos, setAtributos] = useState(null),
    [estructura, setEstructura] = useState(false),
    [error, setError] = useState(""),
    [mensaje, setMensaje] = useState(""),
    [cambios, setCambios] = useState(false),
    [cargando, setCargando] = useState(false),
    [guardando, setGuardando] = useState(false);
  const bus = buses.find((b) => b.id === busId),
    config = planos.find((c) => c.piso === piso),
    problemas = datos ? validarBorrador(asientos, planos, datos.bus) : [],
    activas = categorias.filter((c) => c.activa);
  useEffect(() => {
    let vigente = true;
    busesService
      .listar()
      .then((x) => {
        if (vigente) setBuses(x);
      })
      .catch((e) => {
        if (vigente) setError(e.message);
      });
    return () => {
      vigente = false;
    };
  }, []);
  useEffect(() => {
    const c = new AbortController();
    setDatos(null);
    setCategorias([]);
    setCargando(false);
    setSeleccion(null);
    setAtributos(null);
    setError("");
    setMensaje("");
    if (!busId) return () => c.abort();
    setCargando(true);
    Promise.all([
      flota("/buses/" + busId + "/plano", "GET", undefined, c.signal),
      flota("/categorias", "GET", undefined, c.signal),
    ])
      .then(([d, cats]) => {
        if (c.signal.aborted) return;
        setDatos(d);
        setAsientos(d.asientos);
        setPlanos(d.configuraciones || inferirPlano(d.bus, d.asientos));
        setCategorias(cats);
        setVersion(d.version);
        setPiso(1);
        setCambios(false);
      })
      .catch((e) => {
        if (!c.signal.aborted) setError(e.message);
      })
      .finally(() => {
        if (!c.signal.aborted) setCargando(false);
      });
    return () => c.abort();
  }, [busId]);
  useEffect(() => {
    const advertir = (e) => {
      if (cambios) {
        e.preventDefault();
        e.returnValue = "";
      }
    };
    window.addEventListener("beforeunload", advertir);
    return () => window.removeEventListener("beforeunload", advertir);
  }, [cambios]);
  function cambiarBus(id) {
    if (
      cambios &&
      !window.confirm(
        "Hay cambios sin guardar. ¿Descartarlos y cambiar de bus?",
      )
    )
      return;
    setBusId(id);
  }
  function marcar() {
    setCambios(true);
    setMensaje("");
    setError("");
  }
  function dimension(campo, valor) {
    marcar();
    setPlanos(
      planos.map((c) => (c.piso === piso ? { ...c, [campo]: valor } : c)),
    );
    setSeleccion(null);
    setAtributos(null);
  }
  function celda(fila, columna) {
    if (guardando) return;
    setError("");
    const asiento = asientos.find(
      (a) => a.piso === piso && a.fila === fila && a.columna === columna,
    );
    if (herramienta === "editar") {
      setSeleccion(asiento ? key(asiento) : null);
      setAtributos(asiento ? { ...asiento } : null);
      setEstructura(false);
      return;
    }
    try {
      const nuevo = editarCelda({
        asientos,
        planos,
        piso,
        fila,
        columna,
        herramienta,
        categoria:
          (activas.find((c) => c.codigo === "NORMAL") || activas[0])?.codigo ||
          "NORMAL",
      });
      setAsientos(nuevo.asientos);
      setPlanos(nuevo.planos);
      setSeleccion(null);
      setAtributos(null);
      marcar();
    } catch (e) {
      setError(e.message);
    }
  }
  function aplicar(e) {
    e.preventDefault();
    if (!atributos) return;
    const original = asientos.find((a) => key(a) === seleccion);
    if (!original) return;
    const siguiente = asientos.map((a) =>
      key(a) === seleccion
        ? {
            ...atributos,
            piso: estructura ? Number(atributos.piso) : original.piso,
            fila: estructura ? Number(atributos.fila) : original.fila,
            columna: estructura ? Number(atributos.columna) : original.columna,
            numero: estructura ? atributos.numero : original.numero,
          }
        : a,
    );
    const errores = validarBorrador(siguiente, planos, datos.bus).filter(
      (x) => !x.startsWith("Capacidad:"),
    );
    if (errores.length) {
      setError(errores.join(" "));
      return;
    }
    setAsientos(siguiente);
    setSeleccion(null);
    setAtributos(null);
    marcar();
  }
  function generar() {
    if (
      asientos.length &&
      !window.confirm(
        "Se reemplazará el borrador del plano. Los cambios anteriores sin guardar se perderán. ¿Continuar?",
      )
    )
      return;
    const nuevos = generarAsientos(datos.bus.capacidad, planos);
    if (nuevos.length !== datos.bus.capacidad) {
      setError(
        "No caben los asientos en los pisos. Amplía el plano o elimina espacios especiales.",
      );
      return;
    }
    setAsientos(
      nuevos.map((a) => ({
        ...a,
        categoria:
          (activas.find((c) => c.codigo === "NORMAL") || activas[0])?.codigo ||
          "NORMAL",
      })),
    );
    setSeleccion(null);
    setAtributos(null);
    marcar();
  }
  async function guardar() {
    if (guardando || problemas.length) return;
    setGuardando(true);
    setError("");
    try {
      const d = await flota("/buses/" + busId + "/plano", "PUT", {
        asientos,
        configuraciones: planos,
        version,
      });
      setAsientos(d.asientos);
      setPlanos(d.configuraciones);
      setVersion(d.version);
      setDatos({
        ...datos,
        asientos: d.asientos,
        configuraciones: d.configuraciones,
        version: d.version,
      });
      setCambios(false);
      setMensaje(
        "Plano guardado. Los viajes existentes mantienen su distribución; este plano se usa en viajes nuevos.",
      );
    } catch (e) {
      setError(e.message);
    } finally {
      setGuardando(false);
    }
  }
  function descartar() {
    if (
      !window.confirm(
        "¿Restaurar la última distribución cargada y descartar este borrador?",
      )
    )
      return;
    setAsientos(datos.asientos);
    setPlanos(datos.configuraciones || inferirPlano(datos.bus, datos.asientos));
    setVersion(datos.version);
    setSeleccion(null);
    setAtributos(null);
    setCambios(false);
    setError("");
    setMensaje("Se restauró el plano cargado.");
  }
  return (
    <section className="flota-flex">
      <h2>Distribución de asientos</h2>
      <p>
        El número del asiento es independiente de su ubicación. Los vacíos y
        espacios especiales se guardan junto con el plano.
      </p>
      {error && <p role="alert">{error}</p>}
      {mensaje && <p role="status">{mensaje}</p>}
      <div className="ff-card">
        <label>
          Unidad
          <select
            disabled={guardando}
            value={busId}
            onChange={(e) => cambiarBus(e.target.value)}
          >
            <option value="">Selecciona un bus</option>
            {buses.map((b) => (
              <option key={b.id} value={b.id}>
                {b.numero_unidad} · {b.placa}
              </option>
            ))}
          </select>
        </label>
      </div>
      {cargando && <p role="status">Cargando distribución…</p>}
      {datos && !cargando && (
        <>
          <p>
            <strong>{bus?.numero_unidad}</strong> · Capacidad:{" "}
            {datos.bus.capacidad} · Asientos: {asientos.length} · Versión:{" "}
            {version}
            {cambios ? " · Cambios sin guardar" : ""}
          </p>
          <div className="ff-card ff-form">
            <label>
              Piso
              <select
                disabled={guardando}
                value={piso}
                onChange={(e) => {
                  setPiso(Number(e.target.value));
                  setSeleccion(null);
                  setAtributos(null);
                }}
              >
                {planos.map((c) => (
                  <option key={c.piso} value={c.piso}>
                    Piso {c.piso}
                  </option>
                ))}
              </select>
            </label>
            {[
              ["filas", "Filas", 1, 100],
              ["columnas", "Columnas", 1, 20],
              [
                "pasillo",
                "Columna de pasillo (0: sin pasillo fijo)",
                0,
                config?.columnas || 20,
              ],
            ].map(([campo, titulo, min, max]) => (
              <label key={campo}>
                {titulo}
                <input
                  type="number"
                  min={min}
                  max={max}
                  disabled={guardando}
                  value={config?.[campo] ?? ""}
                  onChange={(e) => dimension(campo, Number(e.target.value))}
                />
              </label>
            ))}
          </div>
          <div className="ff-actions" aria-label="Herramientas del plano">
            {[
              ["editar", "Editar atributos"],
              ["ASIENTO", "Añadir asiento"],
              ...Object.entries(tipos),
            ].map(([k, n]) => (
              <button
                key={k}
                disabled={guardando}
                className="ff-tool"
                aria-pressed={herramienta === k}
                onClick={() => {
                  setHerramienta(k);
                  setSeleccion(null);
                  setAtributos(null);
                }}
              >
                {n}
              </button>
            ))}
          </div>
          <p className="ff-muted">
            Para dejar un hueco, elige Vacío y pulsa la celda. Para una última
            fila de cinco asientos, usa cinco columnas y pasillo 0; marca los
            vacíos del pasillo en las demás filas.
          </p>
          <div className="ff-workspace">
            <div className="ff-card">
              <div className="ff-map-scroll">
                <div
                  className="ff-map"
                  role="group"
                  aria-label={`Plano del piso ${piso}`}
                  style={{
                    gridTemplateColumns: `repeat(${Math.max(1, Math.min(20, config?.columnas || 1))},58px)`,
                  }}
                >
                  {Array.from(
                    { length: Math.max(1, Math.min(100, config?.filas || 1)) },
                    (_, i) => i + 1,
                  ).flatMap((fila) =>
                    Array.from(
                      {
                        length: Math.max(
                          1,
                          Math.min(20, config?.columnas || 1),
                        ),
                      },
                      (_, i) => i + 1,
                    ).map((columna) => {
                      const a = asientos.find(
                          (a) =>
                            a.piso === piso &&
                            a.fila === fila &&
                            a.columna === columna,
                        ),
                        especial = config.espacios.find(
                          (e) => e.fila === fila && e.columna === columna,
                        ),
                        cat = categorias.find((c) => c.codigo === a?.categoria),
                        pasillo = columna === config.pasillo;
                      return (
                        <button
                          key={`${fila}-${columna}`}
                          type="button"
                          className="ff-cell"
                          data-seat={!!a}
                          aria-pressed={!!a && seleccion === key(a)}
                          disabled={guardando || pasillo}
                          style={{ "--seat-color": cat?.color }}
                          aria-label={`Fila ${fila}, columna ${columna}: ${a ? "asiento " + a.numero + ", " + (cat?.nombre || a.categoria) : pasillo ? "pasillo" : tipos[especial?.tipo] || "sin asiento"}`}
                          onClick={() => celda(fila, columna)}
                        >
                          {a ? (
                            <>
                              <strong>{a.numero}</strong>
                              <small>{cat?.nombre || a.categoria}</small>
                            </>
                          ) : pasillo ? (
                            "Pasillo"
                          ) : (
                            tipos[especial?.tipo] || "+"
                          )}
                        </button>
                      );
                    }),
                  )}
                </div>
              </div>
              <div className="ff-actions">
                <button
                  className="btn"
                  disabled={guardando || !activas.length}
                  onClick={generar}
                >
                  Generar distribución inicial
                </button>
                <button
                  className="btn"
                  disabled={guardando || !asientos.length}
                  onClick={() => {
                    if (
                      window.confirm(
                        "¿Renumerar el borrador por piso, fila y columna?",
                      )
                    ) {
                      setAsientos(
                        [...asientos]
                          .sort(
                            (a, b) =>
                              a.piso - b.piso ||
                              a.fila - b.fila ||
                              a.columna - b.columna,
                          )
                          .map((a, i) => ({ ...a, numero: String(i + 1) })),
                      );
                      setSeleccion(null);
                      setAtributos(null);
                      marcar();
                    }
                  }}
                >
                  Renumerar por posición
                </button>
              </div>
            </div>
            <aside className="ff-card ff-sticky">
              {atributos ? (
                <form className="ff-editor" onSubmit={aplicar}>
                  <h3>Asiento {atributos.numero}</h3>
                  <p>
                    Piso {atributos.piso}, fila {atributos.fila}, columna{" "}
                    {atributos.columna}
                  </p>
                  <label>
                    Categoría
                    <select
                      required
                      disabled={guardando}
                      value={atributos.categoria}
                      onChange={(e) =>
                        setAtributos({
                          ...atributos,
                          categoria: e.target.value,
                        })
                      }
                    >
                      {categorias
                        .filter(
                          (c) => c.activa || c.codigo === atributos.categoria,
                        )
                        .map((c) => (
                          <option
                            key={c.codigo}
                            value={c.codigo}
                            disabled={!c.activa}
                          >
                            {c.nombre}
                            {!c.activa ? " (inactiva)" : ""}
                          </option>
                        ))}
                    </select>
                  </label>
                  {[
                    ["preferencial", "Preferencial"],
                    ["accesible", "Accesible"],
                  ].map(([k, n]) => (
                    <label className="ff-check" key={k}>
                      <input
                        type="checkbox"
                        checked={atributos[k]}
                        disabled={guardando}
                        onChange={(e) =>
                          setAtributos({ ...atributos, [k]: e.target.checked })
                        }
                      />
                      {n}
                    </label>
                  ))}
                  <button
                    type="button"
                    className="btn"
                    disabled={guardando}
                    onClick={() => setEstructura(!estructura)}
                  >
                    {estructura
                      ? "Bloquear ubicación y número"
                      : "Editar ubicación y número"}
                  </button>
                  {estructura && (
                    <>
                      <label>
                        Número
                        <input
                          required
                          maxLength={20}
                          pattern="[A-Za-z0-9-]+"
                          value={atributos.numero}
                          onChange={(e) =>
                            setAtributos({
                              ...atributos,
                              numero: e.target.value.toUpperCase(),
                            })
                          }
                        />
                      </label>
                      {[
                        ["piso", "Piso", datos.bus.pisos],
                        ["fila", "Fila", 100],
                        ["columna", "Columna", 20],
                      ].map(([k, n, max]) => (
                        <label key={k}>
                          {n}
                          <input
                            type="number"
                            required
                            min={1}
                            max={max}
                            value={atributos[k]}
                            onChange={(e) =>
                              setAtributos({
                                ...atributos,
                                [k]: Number(e.target.value),
                              })
                            }
                          />
                        </label>
                      ))}
                    </>
                  )}
                  <button className="btn btn-oscuro" disabled={guardando}>
                    Aplicar al borrador
                  </button>
                  <button
                    type="button"
                    className="btn"
                    onClick={() => {
                      setSeleccion(null);
                      setAtributos(null);
                    }}
                  >
                    Cancelar edición
                  </button>
                </form>
              ) : (
                <p>
                  Selecciona un asiento con «Editar atributos». La ubicación
                  permanece bloqueada hasta que actives su edición.
                </p>
              )}
            </aside>
          </div>
          {problemas.length > 0 && (
            <div className="ff-card" role="status">
              <strong>Antes de guardar:</strong>
              <ul>
                {problemas.map((p, i) => (
                  <li key={i}>{p}</li>
                ))}
              </ul>
            </div>
          )}
          <div className="ff-actions">
            <button
              className="btn btn-oscuro"
              disabled={guardando || !cambios || problemas.length > 0}
              onClick={guardar}
            >
              {guardando ? "Guardando…" : "Guardar distribución"}
            </button>
            <button
              className="btn"
              disabled={guardando || !cambios}
              onClick={descartar}
            >
              Descartar borrador
            </button>
          </div>
          <p>
            Los asientos y tarifas de viajes ya publicados no se modifican al
            guardar este plano.
          </p>
        </>
      )}
    </section>
  );
}
