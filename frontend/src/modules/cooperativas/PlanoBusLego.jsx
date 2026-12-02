import { useState } from "react";
import { validarBorrador, renumerarPlano } from "./plano.flexible";
import "./flota-flexible.css";

export function distribucionInicial(
  bus,
  categoria = "NORMAL",
  plantilla = "SIN_BANO",
) {
  const asientos = [],
    configuraciones = [];
  let numero = 1;
  const dosPisos = bus.pisos > 1;
  const conBano = plantilla === "CON_BANO" || plantilla === "DOS_PISOS_BANO";
  for (let piso = 1; piso <= bus.pisos; piso++) {
    const cantidad =
      Math.floor(bus.capacidad / bus.pisos) +
      (piso <= bus.capacidad % bus.pisos ? 1 : 0);
    const banoEnPiso = conBano && piso === 1;
    const traseros = Math.min(banoEnPiso ? 2 : 5, cantidad);
    let pendientes = cantidad - traseros;
    const filasCuerpo = dosPisos
      ? 1 + Math.ceil(Math.max(0, pendientes - 2) / 4)
      : Math.ceil(pendientes / 4);
    const ultima = filasCuerpo + 1;
    const espacios = [];
    if (dosPisos)
      espacios.push(
        { fila: 1, columna: 4, tipo: "ESCALERA" },
        { fila: 1, columna: 5, tipo: "ESCALERA" },
      );
    if (banoEnPiso)
      espacios.push(
        { fila: ultima, columna: 4, tipo: "BANO" },
        { fila: ultima, columna: 5, tipo: "BANO" },
      );
    for (let fila = 1; fila <= filasCuerpo; fila++) {
      const columnas = dosPisos && fila === 1 ? [1, 2] : [1, 2, 4, 5];
      const cantidadFila = Math.max(
        0,
        Math.min(columnas.length, pendientes - (filasCuerpo - fila) * 4),
      );
      for (const columna of columnas.slice(0, cantidadFila)) {
        asientos.push({
          piso,
          fila,
          columna,
          numero: String(numero++),
          categoria,
          preferencial: false,
          accesible: false,
          activo: true,
        });
        pendientes--;
      }
    }
    for (let columna = 1; columna <= traseros; columna++)
      asientos.push({
        piso,
        fila: ultima,
        columna,
        numero: String(numero++),
        categoria,
        preferencial: false,
        accesible: false,
        activo: true,
      });
    configuraciones.push({
      piso,
      filas: ultima,
      columnas: 5,
      pasillo: 0,
      asientoAyudante: piso === 1 && bus.asientoAyudante === true,
      espacios,
    });
  }
  return { asientos, configuraciones };
}

// Quitar solo filas finales sin piezas; los huecos interiores y el pasillo se conservan.
export function ajustarBordesPlano(valor) {
  return {
    ...valor,
    configuraciones: valor.configuraciones.map((c) => {
      const ocupadas = [
        ...valor.asientos.filter((a) => a.piso === c.piso),
        ...c.espacios.filter((e) => e.tipo !== "VACIO"),
      ];
      const filas = Math.max(1, ...ocupadas.map((e) => e.fila));
      return {
        ...c,
        filas,
        espacios: c.espacios.filter((e) => e.fila <= filas),
      };
    }),
  };
}

const piezas = [
  { tipo: "ASIENTO", cantidad: 1, nombre: "1 asiento" },
  { tipo: "ASIENTO", cantidad: 2, nombre: "2 asientos" },
  { tipo: "ASIENTO", cantidad: 3, nombre: "3 asientos" },
  { tipo: "ASIENTO", cantidad: 5, nombre: "Fila de 5" },
  { tipo: "BANO", ancho: 2, nombre: "Baño", icono: "WC" },
  { tipo: "ESCALERA", ancho: 2, nombre: "Escalera", icono: "⇅" },
  { tipo: "PUERTA", nombre: "Puerta", icono: "⇥" },
  { tipo: "VACIO", nombre: "Quitar pieza", icono: "×" },
];
const posicion = (a) => `${a.piso}-${a.fila}-${a.columna}`;
function Sillon({ numero }) {
  return (
    <span className="lego-sillon" aria-hidden="true">
      <span>{numero}</span>
      <i />
    </span>
  );
}

export default function PlanoBusLego({
  bus,
  valor,
  onChange,
  categorias,
  onCapacidadChange,
  onCapacidadSolicitada,
  disabled = false,
}) {
  const [piso, setPiso] = useState(1),
    [pieza, setPieza] = useState(null),
    [seleccion, setSeleccion] = useState(null),
    [error, setError] = useState("");
  const [plantilla, setPlantilla] = useState(() =>
    valor.configuraciones.some((c) => c.espacios.some((e) => e.tipo === "BANO"))
      ? "CON_BANO"
      : "SIN_BANO",
  );
  const [arrastre, setArrastre] = useState(null),
    [sobre, setSobre] = useState(null);
  const { asientos, configuraciones } = valor;
  const asientoAyudante = configuraciones.some(
    (c) => c.piso === 1 && c.asientoAyudante === true,
  );
  const pisoActual = Math.min(piso, bus.pisos);
  const config = configuraciones.find((c) => c.piso === pisoActual);
  const asientoSeleccionado = asientos.find((a) => posicion(a) === seleccion);
  const activas = categorias.filter((c) => c.activa);
  const categoriaDefault =
    (activas.find((c) => c.codigo === "NORMAL") || activas[0])?.codigo ||
    "NORMAL";
  const problemas = validarBorrador(asientos, configuraciones, bus);
  function cambiar(siguiente, opciones) {
    setError("");
    onChange(renumerarPlano(siguiente), opciones);
  }
  function colocar(p, fila, columna) {
    if (!p || disabled || !config) return;
    try {
      if (
        !["ASIENTO", "VACIO", "ESCALERA", "BANO", "PUERTA"].includes(p.tipo) ||
        (p.tipo === "ASIENTO" && ![1, 2, 3, 5].includes(p.cantidad || 1))
      )
        throw Error("Elige una pieza de la barra del editor.");
      if (p.tipo === "ESCALERA" && bus.pisos < 2)
        throw Error("Un bus de un piso no puede tener escaleras entre pisos.");
      let nuevos = asientos.map((a) => ({ ...a }));
      let planos = configuraciones.map((c) => ({
        ...c,
        espacios: c.espacios.map((e) => ({ ...e })),
      }));
      const destino = planos.find((c) => c.piso === pisoActual);
      const origen = p.origen;
      let ajustarCapacidad = false;
      const movido = origen ? nuevos.find((a) => posicion(a) === origen) : null;
      const especialOrigen =
        origen && !movido
          ? planos
              .flatMap((c) => c.espacios.map((e) => ({ ...e, piso: c.piso })))
              .find((e) => posicion(e) === origen)
          : null;
      if (origen === `${pisoActual}-${fila}-${columna}`) return;
      if (p.tipo === "VACIO") {
        nuevos = nuevos.filter(
          (a) =>
            !(
              a.piso === pisoActual &&
              a.fila === fila &&
              a.columna === columna
            ),
        );
        const especial = destino.espacios.find(
          (e) => e.fila === fila && e.columna === columna,
        );
        let ancho = 1;
        if (especial)
          while (
            destino.espacios.some(
              (e) =>
                e.fila === fila &&
                e.columna === columna + ancho &&
                e.tipo === especial.tipo,
            )
          )
            ancho++;
        destino.espacios = destino.espacios.filter(
          (e) =>
            !(
              e.fila === fila &&
              e.columna >= columna &&
              e.columna < columna + ancho
            ),
        );
      } else {
        const cantidad = p.tipo === "ASIENTO" ? p.cantidad || 1 : p.ancho || 1;
        const celdas = Array.from({ length: cantidad }, (_, i) => columna + i);
        if (p.tipo === "ASIENTO" && cantidad === 5 && fila !== config.filas)
          throw Error(
            "La fila de cinco asientos solo puede colocarse al final del bus.",
          );
        if (config.columnas >= 3 && fila < config.filas && celdas.includes(3))
          throw Error(
            "No puedes ocupar el centro: las filas intermedias deben dejar libre el pasillo.",
          );
        if (
          columna < 1 ||
          celdas.at(-1) > config.columnas ||
          fila > config.filas ||
          celdas.includes(config.pasillo)
        )
          throw Error(
            "La pieza no cabe aquí. Elige una zona libre o amplía el plano.",
          );
        if (origen && !movido && !especialOrigen)
          throw Error("La pieza de origen cambió. Vuelve a seleccionarla.");
        if (movido) nuevos = nuevos.filter((a) => posicion(a) !== origen);
        if (especialOrigen)
          for (const c of planos)
            c.espacios = c.espacios.filter(
              (e) =>
                !(
                  c.piso === especialOrigen.piso &&
                  e.fila === especialOrigen.fila &&
                  e.columna >= especialOrigen.columna &&
                  e.columna < especialOrigen.columna + (p.ancho || 1)
                ),
            );
        if (p.tipo !== "ASIENTO") {
          const reemplazados = nuevos.filter(
            (a) =>
              a.piso === pisoActual &&
              a.fila === fila &&
              celdas.includes(a.columna),
          );
          if (reemplazados.length) {
            const capacidad = nuevos.length - reemplazados.length;
            if (capacidad < 1)
              throw Error("Debe quedar al menos un asiento de pasajero.");
            if (
              !window.confirm(
                `Esta pieza reemplazará ${reemplazados.length} asiento(s). La capacidad de pasajeros será ${capacidad}. ¿Continuar?`,
              )
            )
              return;
            nuevos = nuevos.filter((a) => !reemplazados.includes(a));
            ajustarCapacidad = true;
          }
        }
        if (
          celdas.some(
            (col) =>
              nuevos.some(
                (a) =>
                  a.piso === pisoActual && a.fila === fila && a.columna === col,
              ) ||
              destino.espacios.some(
                (e) => e.fila === fila && e.columna === col,
              ),
          )
        )
          throw Error(
            "Esta posición está ocupada. Mueve o quita primero la pieza que está ahí.",
          );
        if (p.tipo === "ASIENTO") {
          if (nuevos.length + cantidad > bus.capacidad)
            throw Error(
              `La capacidad es ${bus.capacidad}. Mueve o quita asientos antes de añadir otros.`,
            );
          const usados = new Set(nuevos.map((a) => String(a.numero)));
          for (const col of celdas) {
            let n = 1;
            while (usados.has(String(n))) n++;
            const a = movido || {
              numero: String(n),
              categoria: categoriaDefault,
              accesible: false,
              preferencial: false,
              activo: true,
            };
            usados.add(a.numero);
            nuevos.push({ ...a, piso: pisoActual, fila, columna: col });
          }
        } else
          for (const col of celdas)
            destino.espacios.push({ fila, columna: col, tipo: p.tipo });
      }
      cambiar(
        { asientos: nuevos, configuraciones: planos },
        { ajustarCapacidad },
      );
      setSeleccion(null);
      if (origen) setPieza(null);
    } catch (e) {
      setError(e.message);
    }
  }
  function iniciar(e, p) {
    setArrastre(p);
    setPieza(p);
    setError("");
    e.dataTransfer.effectAllowed = p.origen ? "move" : "copy";
    e.dataTransfer.setData("text/plain", JSON.stringify(p));
  }
  function dimension(campo, n) {
    if (!Number.isInteger(n) || n < 1 || n > (campo === "filas" ? 100 : 5))
      return;
    const ocupado =
      asientos.some(
        (a) =>
          a.piso === pisoActual && (campo === "filas" ? a.fila : a.columna) > n,
      ) ||
      config.espacios.some((e) => (campo === "filas" ? e.fila : e.columna) > n);
    if (ocupado) {
      setError(
        "Mueve o quita primero las piezas que quedarían fuera del plano.",
      );
      return;
    }
    const siguiente = {
      ...valor,
      configuraciones: configuraciones.map((c) =>
        c.piso === pisoActual
          ? {
              ...c,
              [campo]: n,
              pasillo: campo === "columnas" && c.pasillo > n ? 0 : c.pasillo,
            }
          : c,
      ),
    };
    const problemas = validarBorrador(
      siguiente.asientos,
      siguiente.configuraciones,
      bus,
    ).filter((x) => !x.startsWith("Capacidad:"));
    if (problemas.length) {
      setError(problemas.join(" "));
      return;
    }
    cambiar(siguiente);
  }

  function atributos(campo, dato) {
    cambiar({
      ...valor,
      asientos: asientos.map((a) =>
        posicion(a) === seleccion ? { ...a, [campo]: dato } : a,
      ),
    });
  }
  return (
    <section className="lego-editor">
      <div className="ff-actions lego-cabecera">
        <div>
          <h3>Diseña el interior del bus</h3>
          <p>
            Arrastra las piezas al plano. También puedes elegir una pieza y
            pulsar su destino. La fila de cinco solo se permite al final; el
            pasillo central permanece libre.
          </p>
        </div>
        <span
          className={
            asientos.length === bus.capacidad
              ? "lego-cupo completo"
              : "lego-cupo"
          }
        >
          {asientos.length} / {bus.capacidad} asientos
        </span>
      </div>
      <div className="lego-plantillas ff-card">
        <label className="lego-capacidad-campo">
          Capacidad de pasajeros *
          <input
            type="number"
            required
            min="1"
            max="100"
            step="1"
            value={Number.isNaN(bus.capacidad) ? "" : bus.capacidad}
            disabled={disabled}
            onChange={(e) => onCapacidadSolicitada?.(e.target.value)}
          />
        </label>
        <label>
          Distribución predeterminada
          <select
            value={plantilla}
            disabled={disabled}
            onChange={(e) => setPlantilla(e.target.value)}
          >
            <option value="SIN_BANO">
              {bus.pisos > 1
                ? "Dos pisos con escalera · sin baño"
                : "Un piso sin baño · última fila de 5 asientos"}
            </option>
            <option value="CON_BANO">
              {bus.pisos > 1
                ? "Dos pisos con escalera · baño en el primer piso"
                : "Un piso con baño · última fila de 2 asientos y baño"}
            </option>
          </select>
        </label>
        <button
          type="button"
          className="btn btn-oscuro"
          disabled={disabled}
          onClick={() => {
            if (
              window.confirm(
                "¿Aplicar esta plantilla y reemplazar el borrador del plano?",
              )
            ) {
              if (
                !Number.isInteger(bus.capacidad) ||
                bus.capacidad < 1 ||
                bus.capacidad > 100
              ) {
                setError("La capacidad debe estar entre 1 y 100 pasajeros.");
                return;
              }
              cambiar(distribucionInicial(bus, categoriaDefault, plantilla), {
                capacidad: bus.capacidad,
              });
              setSeleccion(null);
              setPieza(null);
            }
          }}
        >
          Aplicar distribución
        </button>
      </div>
      <div className="lego-layout">
        <div className="lego-cabina-opciones ff-card">
          <label className="ff-check">
            <input
              type="checkbox"
              checked={asientoAyudante}
              disabled={disabled}
              onChange={(e) =>
                cambiar({
                  ...valor,
                  configuraciones: configuraciones.map((c) =>
                    c.piso === 1
                      ? { ...c, asientoAyudante: e.target.checked }
                      : c,
                  ),
                })
              }
            />
            Incluir asiento auxiliar para el ayudante junto al conductor
          </label>
          <small>
            Ubicado en la cabina del primer piso. No tiene número de pasajero y
            no se vende ni suma capacidad de pasajeros.
          </small>
        </div>
        <aside className="ff-card lego-paleta">
          <h4>Piezas para añadir</h4>
          <div className="lego-piezas">
            {piezas
              .filter((p) => p.tipo !== "ESCALERA" || bus.pisos > 1)
              .map((p) => (
                <button
                  type="button"
                  key={p.nombre}
                  draggable={
                    !disabled &&
                    p.tipo !== "VACIO" &&
                    !(
                      p.tipo === "ASIENTO" &&
                      asientos.length + p.cantidad > bus.capacidad
                    )
                  }
                  disabled={
                    disabled ||
                    (p.tipo === "ASIENTO" &&
                      asientos.length + p.cantidad > bus.capacidad)
                  }
                  title={
                    p.tipo === "ASIENTO" &&
                    asientos.length + p.cantidad > bus.capacidad
                      ? "Capacidad completa: mueve o quita asientos antes de añadir."
                      : p.nombre
                  }
                  aria-pressed={pieza?.nombre === p.nombre && !pieza?.origen}
                  className="lego-pieza"
                  onDragStart={(e) => iniciar(e, p)}
                  onDragEnd={() => {
                    setArrastre(null);
                    setSobre(null);
                  }}
                  onClick={() => {
                    setPieza(pieza?.nombre === p.nombre ? null : p);
                    setSeleccion(null);
                    setError("");
                  }}
                >
                  <span className="lego-pieza-icono">
                    {p.tipo === "ASIENTO"
                      ? Array.from({ length: p.cantidad }, (_, i) => (
                          <Sillon key={i} />
                        ))
                      : p.icono}
                  </span>
                  <span>{p.nombre}</span>
                </button>
              ))}
          </div>
          {pieza && (
            <p className="lego-aviso">
              {pieza.origen
                ? "Selecciona el destino de la pieza."
                : `${pieza.nombre}: pulsa una celda del plano.`}{" "}
              <button type="button" onClick={() => setPieza(null)}>
                Cancelar
              </button>
            </p>
          )}
          <div className="lego-leyenda">
            {activas.map((c) => (
              <span key={c.codigo}>
                <i style={{ background: c.color }} />
                {c.nombre}
              </span>
            ))}
          </div>
          {asientoSeleccionado && (
            <div className="lego-propiedades">
              <h4>Asiento {asientoSeleccionado.numero}</h4>
              <small>Número generado automáticamente.</small>
              <label>
                Categoría
                <select
                  disabled={disabled}
                  value={asientoSeleccionado.categoria}
                  onChange={(e) => atributos("categoria", e.target.value)}
                >
                  {categorias
                    .filter(
                      (c) =>
                        c.activa || c.codigo === asientoSeleccionado.categoria,
                    )
                    .map((c) => (
                      <option
                        key={c.codigo}
                        value={c.codigo}
                        disabled={!c.activa}
                      >
                        {c.nombre}
                      </option>
                    ))}
                </select>
              </label>
              {["preferencial", "accesible"].map((k) => (
                <label className="ff-check" key={k}>
                  <input
                    type="checkbox"
                    disabled={disabled}
                    checked={asientoSeleccionado[k]}
                    onChange={(e) => atributos(k, e.target.checked)}
                  />
                  {k === "preferencial" ? "Preferencial" : "Accesible"}
                </label>
              ))}
              <button
                type="button"
                className="btn"
                disabled={disabled}
                onClick={() =>
                  setPieza({ tipo: "ASIENTO", cantidad: 1, origen: seleccion })
                }
              >
                Mover asiento
              </button>
            </div>
          )}
        </aside>
        <div className="ff-card lego-lienzo">
          <div className="lego-controles">
            <label>
              Piso
              <select
                value={pisoActual}
                disabled={disabled}
                onChange={(e) => {
                  setPiso(Number(e.target.value));
                  setSeleccion(null);
                }}
              >
                {configuraciones.map((c) => (
                  <option key={c.piso} value={c.piso}>
                    Piso {c.piso}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Filas
              <input
                type="number"
                min="1"
                max="100"
                disabled={disabled}
                value={config?.filas || 1}
                onChange={(e) => dimension("filas", Number(e.target.value))}
              />
            </label>
            <label>
              Columnas
              <input
                type="number"
                min="1"
                max="5"
                disabled={disabled}
                value={config?.columnas || 5}
                onChange={(e) => dimension("columnas", Number(e.target.value))}
              />
            </label>
          </div>
          {error && <p role="alert">{error}</p>}
          <div className="lego-scroll">
            <div className="lego-bus">
              <div className="lego-frente">
                {pisoActual === 1 ? (
                  <>
                    <span className="lego-conductor">
                      ◉<small>Conductor</small>
                    </span>
                    {asientoAyudante ? (
                      <span
                        className="lego-ayudante"
                        title="Asiento auxiliar del ayudante · no vendible"
                      >
                        <Sillon />
                        <small>Ayudante</small>
                      </span>
                    ) : (
                      <span>Frente del bus</span>
                    )}
                    <span className="lego-ingreso">
                      <b>▤</b>
                      <small>Gradas de ingreso</small>
                    </span>
                  </>
                ) : (
                  <span>Frente · Piso {pisoActual}</span>
                )}
              </div>
              <div
                className="lego-grid"
                role="group"
                aria-label={`Distribución del piso ${pisoActual}`}
                style={{
                  gridTemplateColumns: `repeat(${config?.columnas || 5}, var(--lego-celda, 52px))`,
                }}
              >
                {config &&
                  Array.from({ length: config.filas }, (_, f) =>
                    Array.from({ length: config.columnas }, (_, c) => {
                      const fila = f + 1,
                        columna = c + 1,
                        k = `${pisoActual}-${fila}-${columna}`;
                      const a = asientos.find((a) => posicion(a) === k),
                        especial = config.espacios.find(
                          (e) => e.fila === fila && e.columna === columna,
                        ),
                        pasillo = config.pasillo === columna;
                      if (
                        especial &&
                        especial.tipo !== "VACIO" &&
                        config.espacios.some(
                          (e) =>
                            e.fila === fila &&
                            e.columna === columna - 1 &&
                            e.tipo === especial.tipo,
                        )
                      )
                        return null;
                      let ancho = 1;
                      if (especial && especial.tipo !== "VACIO")
                        while (
                          config.espacios.some(
                            (e) =>
                              e.fila === fila &&
                              e.columna === columna + ancho &&
                              e.tipo === especial.tipo,
                          )
                        )
                          ancho++;
                      const cat = categorias.find(
                        (c) => c.codigo === a?.categoria,
                      );
                      const p = a
                        ? { tipo: "ASIENTO", cantidad: 1, origen: k }
                        : especial && especial.tipo !== "VACIO"
                          ? { tipo: especial.tipo, ancho, origen: k }
                          : null;
                      const titulo = a
                        ? `Asiento ${a.numero} · ${cat?.nombre || a.categoria}`
                        : piezas.find((p) => p.tipo === especial?.tipo)
                            ?.nombre || (pasillo ? "Pasillo" : "Espacio libre");
                      const resaltar =
                        sobre?.fila === fila &&
                        columna >= sobre.columna &&
                        columna <
                          sobre.columna +
                            (arrastre?.cantidad || arrastre?.ancho || 1);
                      return (
                        <button
                          key={k}
                          type="button"
                          className={`lego-celda ${a ? "con-asiento" : especial && especial.tipo !== "VACIO" ? "con-elemento" : "libre"} ${pasillo || (!a && !especial && columna === 3 && fila < config.filas) ? "pasillo" : ""} ${resaltar ? "destino" : ""}`}
                          style={{
                            "--seat-color": cat?.color || "#38708a",
                            gridColumn: `${columna} / span ${ancho}`,
                            gridRow: fila,
                          }}
                          aria-pressed={seleccion === k}
                          aria-label={`Fila ${fila}, columna ${columna}: ${titulo}`}
                          title={titulo}
                          disabled={disabled || pasillo}
                          draggable={!!p && !disabled}
                          onDragStart={(e) => {
                            if (p) iniciar(e, p);
                          }}
                          onDragEnd={() => {
                            setArrastre(null);
                            setSobre(null);
                          }}
                          onDragOver={(e) => {
                            if (!pasillo) {
                              e.preventDefault();
                              setSobre({ fila, columna });
                            }
                          }}
                          onDragLeave={() => setSobre(null)}
                          onDrop={(e) => {
                            e.preventDefault();
                            let p = arrastre;
                            try {
                              p = JSON.parse(
                                e.dataTransfer.getData("text/plain"),
                              );
                            } catch { /* Conservar la pieza local si el dato arrastrado no es JSON. */ }
                            colocar(p, fila, columna);
                            setArrastre(null);
                            setSobre(null);
                          }}
                          onClick={() => {
                            if (pieza) colocar(pieza, fila, columna);
                            else {
                              setSeleccion(a ? k : null);
                              if (p && !a) setPieza(p);
                            }
                          }}
                        >
                          {a ? (
                            <>
                              <Sillon numero={a.numero} />
                              {a.accesible && (
                                <small className="lego-insignia">♿</small>
                              )}
                              {a.preferencial && (
                                <small className="lego-insignia">P</small>
                              )}
                            </>
                          ) : especial && especial.tipo !== "VACIO" ? (
                            <>
                              <b>
                                {
                                  piezas.find((p) => p.tipo === especial.tipo)
                                    ?.icono
                                }
                              </b>
                              <small>{titulo}</small>
                            </>
                          ) : (
                            <span aria-hidden="true">
                              {pasillo || (columna === 3 && fila < config.filas)
                                ? "·"
                                : asientos.length < bus.capacidad
                                  ? "+"
                                  : ""}
                            </span>
                          )}
                        </button>
                      );
                    }),
                  )}
              </div>
              <div className="lego-atras">Parte posterior</div>
            </div>
          </div>
          <p className="ff-muted">
            Los espacios libres no son asientos. La numeración se actualiza
            automáticamente de frente a atrás y de izquierda a derecha. El
            espacio central es el pasillo, no capacidad adicional.
          </p>
        </div>
      </div>
      {problemas.length > 0 && (
        <div className="lego-pendientes" role="status">
          <strong>Para continuar:</strong>
          <ul>
            {problemas.map((p) => (
              <li key={p}>{p}</li>
            ))}
          </ul>
          {asientos.length > 0 && asientos.length !== bus.capacidad && (
            <button
              type="button"
              className="btn"
              disabled={disabled || asientos.length > 100}
              onClick={() => onCapacidadChange?.(asientos.length)}
            >
              Usar capacidad de {asientos.length} pasajeros
            </button>
          )}
        </div>
      )}
    </section>
  );
}
