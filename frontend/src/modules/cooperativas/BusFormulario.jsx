import { useEffect, useRef, useState } from "react";
import Dialogo from "../../components/ui/Dialogo";
import { busesService } from "./services/buses.service";
import { flota } from "./services/flota.service";
import {
  inferirPlano,
  validarBorrador,
  renumerarPlano,
} from "./plano.flexible";
import PlanoBusLego, {
  distribucionInicial,
  ajustarBordesPlano,
} from "./PlanoBusLego";
import SelectorPersonalBus from "./SelectorPersonalBus";
import "./flota-flexible.css";

const alcanceGrupo = (tipo) =>
  tipo === "LOCAL"
    ? "CANTONAL"
    : tipo === "LARGA_DISTANCIA"
      ? "REGIONAL"
      : tipo;
const forma = (b) => ({
  placa: b?.placa || "",
  color: b?.color || "",
  marcaChasis: b?.marca_chasis || "",
  marcaCarroceria: b?.marca_carroceria || "",
  anio: b?.anio == null ? "" : String(b.anio),
  pisos: b?.pisos || 1,
  capacidad: b?.capacidad || 40,
  alcance: alcanceGrupo(b?.grupos_buses?.tipo) || "CANTONAL",
  grupoId: b?.grupo_id || "",
  imagenUrl: b?.imagen_url || "",
  comodidades: b?.bus_comodidades?.map((c) => c.comodidad) || [],
});

export default function BusFormulario({ bus, onClose, onSaved }) {
  const [form, setForm] = useState(() => forma(bus)),
    [paso, setPaso] = useState(0),
    [plano, setPlano] = useState(null);
  const [categorias, setCategorias] = useState([]),
    [grupos, setGrupos] = useState([]),
    [comodidades, setComodidades] = useState([]),
    [personal, setPersonal] = useState([]),
    [asignacionesEsperadas, setAsignacionesEsperadas] = useState([]),
    [seleccionados, setSeleccionados] = useState([]),
    [historial, setHistorial] = useState([]);
  const [id, setId] = useState(bus?.id || null),
    [numero, setNumero] = useState(bus?.numero_unidad || ""),
    [version, setVersion] = useState(0),
    [archivo, setArchivo] = useState(null),
    [preview, setPreview] = useState("");
  const [error, setError] = useState(""),
    [cargando, setCargando] = useState(true),
    [guardando, setGuardando] = useState(false),
    [sucio, setSucio] = useState(false);
  const datosRef = useRef(null);
  const solicitudNumero = useRef(crypto.randomUUID());
  const [reservaId, setReservaId] = useState(null);
  const geometriaRef = useRef({
    pisos: bus?.pisos || 1,
    capacidad: bus?.capacidad || 40,
  });
  const busPlano = {
    pisos: Number(form.pisos),
    capacidad: Number(form.capacidad),
    asientoAyudante:
      plano?.configuraciones.some(
        (c) => c.piso === 1 && c.asientoAyudante === true,
      ) || false,
  };
  const catsActivas = categorias.filter((c) => c.activa);
  const catDefault =
    (catsActivas.find((c) => c.codigo === "NORMAL") || catsActivas[0])
      ?.codigo || "NORMAL";
  useEffect(() => {
    const c = new AbortController();
    Promise.all([
      flota("/categorias", "GET", undefined, c.signal),
      busesService.listarGrupos(),
      busesService.listarComodidades(),
      flota("/personal-disponible", "GET", undefined, c.signal),
      bus ? flota(`/buses/${bus.id}/plano`, "GET", undefined, c.signal) : null,
      bus ? flota(`/buses/${bus.id}/personal`, "GET", undefined, c.signal) : [],
      bus
        ? null
        : flota(
            "/reservar-numero",
            "POST",
            { solicitudId: solicitudNumero.current },
            c.signal,
          ),
    ])
      .then(([cats, gr, co, pe, pl, hi, numeracion]) => {
        if (c.signal.aborted) return;
        if (numeracion) {
          setNumero(numeracion.numeroUnidad);
          setReservaId(numeracion.reservaId);
        }
        setCategorias(cats);
        setGrupos(gr);
        setComodidades(co);
        setPersonal(pe);
        setHistorial(hi);
        setAsignacionesEsperadas(hi.filter(h => !h.retirado_en).map(h => h.id));
        setSeleccionados(
          hi.filter((h) => !h.retirado_en).map((h) => h.usuario_id),
        );
        const categoria =
          (
            cats.find((c) => c.activa && c.codigo === "NORMAL") ||
            cats.find((c) => c.activa)
          )?.codigo || "NORMAL";
        if (pl?.asientos?.length)
          setPlano(
            renumerarPlano(
              ajustarBordesPlano({
                asientos: pl.asientos,
                configuraciones: (
                  pl.configuraciones || inferirPlano(pl.bus, pl.asientos)
                ).map((c) => ({ ...c, pasillo: 0 })),
              }),
            ),
          );
        else
          setPlano(
            distribucionInicial(
              { pisos: bus?.pisos || 1, capacidad: bus?.capacidad || 40 },
              categoria,
            ),
          );
        setVersion(pl?.version || 0);
      })
      .catch((e) => {
        if (!c.signal.aborted) setError(e.message);
      })
      .finally(() => {
        if (!c.signal.aborted) setCargando(false);
      });
    return () => c.abort();
  }, [bus]);
  useEffect(() => {
    if (!archivo) {
      setPreview("");
      return;
    }
    const url = URL.createObjectURL(archivo);
    setPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [archivo]);
  useEffect(() => {
    const advertir = (e) => {
      if (sucio) {
        e.preventDefault();
        e.returnValue = "";
      }
    };
    window.addEventListener("beforeunload", advertir);
    return () => window.removeEventListener("beforeunload", advertir);
  }, [sucio]);
  function actualizar(campo, valor) {
    setForm((f) => ({
      ...f,
      [campo]: valor,
      ...(campo === "alcance" ? { grupoId: "" } : {}),
    }));
    setSucio(true);
    setError("");
  }
  function validarDatos() {
    if (datosRef.current && !datosRef.current.reportValidity()) return false;
    for (const [k, n] of [
      ["placa", "la placa"],
      ["color", "el color"],
      ["marcaChasis", "la marca del chasis"],
      ["marcaCarroceria", "la marca de carrocería"],
    ]) {
      if (!String(form[k]).trim()) {
        setError(`Completa ${n}.`);
        setPaso(0);
        return false;
      }
    }
    if (!/^[A-Z0-9-]{4,15}$/.test(form.placa.trim().toUpperCase())) {
      setError("La placa debe tener entre 4 y 15 letras, números o guiones.");
      setPaso(0);
      return false;
    }
    if (!id && (!numero || !reservaId)) {
      setError("Espera a que se cargue el número de unidad.");
      return false;
    }
    if (
      !Number.isInteger(Number(form.capacidad)) ||
      form.capacidad < 1 ||
      form.capacidad > 100 ||
      ![1, 2].includes(Number(form.pisos))
    ) {
      setError(
        "Selecciona una capacidad de 1 a 100 pasajeros en la distribución de asientos.",
      );
      setPaso(1);
      return false;
    }
    if (
      form.anio &&
      (!Number.isInteger(Number(form.anio)) ||
        form.anio < 1950 ||
        form.anio > new Date().getFullYear() + 1)
    ) {
      setError("Revisa el año del bus.");
      setPaso(0);
      return false;
    }
    if (form.imagenUrl && !/^(https?:\/\/|\/)/.test(form.imagenUrl)) {
      setError("La imagen debe tener una URL válida.");
      setPaso(0);
      return false;
    }
    if (!["CANTONAL", "PROVINCIAL", "REGIONAL"].includes(form.alcance)) {
      setError("Selecciona el ámbito de operación.");
      setPaso(0);
      return false;
    }
    if (
      plano &&
      (geometriaRef.current.pisos !== Number(form.pisos) ||
        geometriaRef.current.capacidad !== Number(form.capacidad))
    ) {
      if (
        !window.confirm(
          "Cambiar la capacidad o los pisos preparará una nueva distribución predeterminada. ¿Continuar?",
        )
      )
        return false;
      const siguiente = {
        pisos: Number(form.pisos),
        capacidad: Number(form.capacidad),
        asientoAyudante: busPlano.asientoAyudante,
      };
      const tipo = plano.configuraciones.some((c) =>
        c.espacios.some((e) => e.tipo === "BANO"),
      )
        ? "CON_BANO"
        : "SIN_BANO";
      const nuevo = distribucionInicial(siguiente, catDefault, tipo);
      setPlano(nuevo);
      geometriaRef.current = siguiente;
      return nuevo;
    }
    return true;
  }
  function aceptarCapacidad(capacidad) {
    if (!Number.isInteger(capacidad) || capacidad < 1 || capacidad > 100)
      return;
    setForm((f) => ({ ...f, capacidad }));
    geometriaRef.current = { pisos: Number(form.pisos), capacidad };
    setSucio(true);
    setError("");
  }
  function validarPlano(valor = plano) {
    if (!valor) {
      setError("Espera a que se cargue la distribución.");
      return false;
    }
    const errores = validarBorrador(valor.asientos, valor.configuraciones, {
      ...busPlano,
      capacidad: valor.asientos.length,
    });
    if (valor.asientos.length < 1 || valor.asientos.length > 100)
      errores.push("El bus debe tener entre 1 y 100 asientos de pasajeros.");
    if (!catsActivas.length)
      errores.push("Necesitas al menos una categoría de asiento activa.");
    if (
      valor.asientos.some(
        (a) => !catsActivas.some((c) => c.codigo === a.categoria),
      )
    )
      errores.push("Reemplaza las categorías inactivas del plano.");
    if (errores.length) {
      setError(errores.join(" "));
      setPaso(1);
      return false;
    }
    if (valor.asientos.length !== busPlano.capacidad) {
      if (
        !window.confirm(
          `El plano tiene ${valor.asientos.length} asientos de pasajeros. El baño y las escaleras no cuentan como pasajeros. ¿Guardar esta capacidad y continuar?`,
        )
      )
        return false;
      aceptarCapacidad(valor.asientos.length);
    }
    return true;
  }
  function ir(destino) {
    if (guardando || cargando) return;
    if (destino > paso) {
      const valido = validarDatos();
      if (
        !valido ||
        (destino === 2 && !validarPlano(valido === true ? plano : valido))
      )
        return;
    }
    setError("");
    setPaso(destino);
  }
  function cerrar() {
    if (
      !guardando &&
      (!sucio || window.confirm("¿Cerrar y descartar los cambios sin guardar?"))
    )
      onClose();
  }
  async function guardar() {
    if (guardando) return;
    const valido = validarDatos();
    if (!valido || !validarPlano(valido === true ? plano : valido)) return;
    const definitivo = valido === true ? plano : valido;
    setGuardando(true);
    setError("");
    let registrado = false;
    try {
      const resultado = await flota("/guardar-bus", "POST", {
        id,
        reservaId,
        version,
        bus: {
          ...form,
          pisos: Number(form.pisos),
          capacidad: definitivo.asientos.length,
          anio: form.anio ? Number(form.anio) : null,
          imagenUrl: form.imagenUrl || null,
        },
        ...definitivo,
        personal: seleccionados,
        asignacionesEsperadas,
      });
      setId(resultado.id);
      setNumero(resultado.numero_unidad);
      setVersion(resultado.version);
      setAsignacionesEsperadas(resultado.asignacionesVersion);
      registrado = true;
      if (archivo) {
        const body = new FormData();
        body.append("archivo", archivo);
        const r = await fetch(`/api/imagenes-buses/${resultado.id}`, {
          method: "POST",
          credentials: "include",
          body,
        });
        const b = await r.json();
        if (!r.ok) throw Error(b.error || "No se pudo cargar la imagen.");
        setForm((f) => ({ ...f, imagenUrl: b.datos.imagen_url }));
        setArchivo(null);
      }
      setSucio(false);
      onSaved();
    } catch (e) {
      setError(
        registrado
          ? `El bus, los asientos y el personal ya se guardaron. La imagen sigue pendiente: ${e.message} Puedes volver a guardar sin duplicar el bus.`
          : e.message,
      );
    } finally {
      setGuardando(false);
    }
  }
  const integrantes = [
    ...personal,
    ...historial
      .filter(
        (h) => !h.retirado_en && !personal.some((p) => p.id === h.usuario_id),
      )
      .map((h) => ({
        id: h.usuario_id,
        nombres: h.nombres,
        apellidos: h.apellidos,
        rol: h.puesto,
        bus_id: id,
        inhabilitado: true,
      })),
  ];
  function seleccionarPersonal(usuarioId, elegido) {
    setSeleccionados((actuales) =>
      elegido
        ? [...new Set([...actuales, usuarioId])]
        : actuales.filter((actual) => actual !== usuarioId),
    );
    setSucio(true);
  }
  return (
    <Dialogo
      overlayProps={{ className: "bus-asistente-fondo" }}
      panelProps={{
        className: "flota-flex bus-asistente",
        "aria-labelledby": "bus-asistente-titulo",
      }}
    >
      <header className="bus-asistente-cab">
        <div>
          <h2 id="bus-asistente-titulo">
            {id ? "Editar bus" : "Registrar bus"}
          </h2>
          <p>{numero ? `Unidad ${numero}` : "Cargando número de unidad…"}</p>
        </div>
        <button
          type="button"
          className="btn"
          aria-label="Cerrar formulario del bus"
          disabled={guardando}
          onClick={cerrar}
        >
          ×
        </button>
      </header>
      <nav className="bus-pasos" aria-label="Pasos del registro">
        {["Datos del bus", "Distribución de asientos", "Chofer y personal"].map(
          (n, i) => (
            <button
              type="button"
              key={n}
              aria-current={paso === i ? "step" : undefined}
              disabled={cargando || guardando}
              onClick={() => ir(i)}
            >
              <b>{i + 1}</b>
              {n}
            </button>
          ),
        )}
      </nav>
      {error && <p role="alert">{error}</p>}
      {cargando ? (
        <p role="status">Cargando configuración…</p>
      ) : !plano ? (
        <p>No se pudo cargar el formulario. Cierra e inténtalo nuevamente.</p>
      ) : (
        <>
          {paso === 0 && (
            <form
              ref={datosRef}
              className="bus-datos"
              onSubmit={(e) => {
                e.preventDefault();
                ir(1);
              }}
            >
              <p>
                Los campos con * son obligatorios. La fotografía, el año, las
                comodidades y el personal se pueden configurar después.
              </p>
              <fieldset disabled={guardando}>
                <div className="ff-form">
                  <label>
                    Número de unidad
                    <input
                      readOnly
                      aria-readonly="true"
                      value={numero || "Cargando…"}
                    />
                  </label>
                  <label>
                    Ámbito de operación *
                    <select
                      value={form.alcance}
                      onChange={(e) => actualizar("alcance", e.target.value)}
                    >
                      <option value="CANTONAL">Cantonal</option>
                      <option value="PROVINCIAL">Provincial</option>
                      <option value="REGIONAL">Regional</option>
                    </select>
                  </label>
                  <label>
                    Grupo de buses
                    <select
                      value={form.grupoId}
                      onChange={(e) => actualizar("grupoId", e.target.value)}
                    >
                      <option value="">
                        Asignar grupo automáticamente según el ámbito
                      </option>
                      {grupos
                        .filter((g) => alcanceGrupo(g.tipo) === form.alcance)
                        .map((g) => (
                          <option key={g.id} value={g.id}>
                            {g.nombre}
                          </option>
                        ))}
                    </select>
                  </label>
                  {[
                    ["placa", "Placa", 15],
                    ["color", "Color", 100],
                    ["marcaChasis", "Marca del chasis", 100],
                    ["marcaCarroceria", "Marca de carrocería", 100],
                  ].map(([k, n, max]) => (
                    <label key={k}>
                      {n} *
                      <input
                        required
                        maxLength={max}
                        pattern={
                          k === "placa" ? "[A-Za-z0-9-]{4,15}" : undefined
                        }
                        value={form[k]}
                        onChange={(e) =>
                          actualizar(
                            k,
                            k === "placa"
                              ? e.target.value.toUpperCase()
                              : e.target.value,
                          )
                        }
                      />
                    </label>
                  ))}
                  <label>
                    Año (opcional)
                    <input
                      type="number"
                      min="1950"
                      max={new Date().getFullYear() + 1}
                      value={form.anio}
                      onChange={(e) => actualizar("anio", e.target.value)}
                    />
                  </label>
                  <label>
                    Pisos *
                    <select
                      value={form.pisos}
                      onChange={(e) =>
                        actualizar("pisos", Number(e.target.value))
                      }
                    >
                      <option value={1}>1 piso</option>
                      <option value={2}>2 pisos</option>
                    </select>
                  </label>

                  <label>
                    Imagen del bus (opcional)
                    <input
                      type="file"
                      accept="image/png,image/jpeg,image/webp"
                      onChange={(e) => {
                        const f = e.target.files?.[0];
                        if (
                          f &&
                          (!["image/png", "image/jpeg", "image/webp"].includes(
                            f.type,
                          ) ||
                            f.size > 2 * 1024 * 1024)
                        ) {
                          setError(
                            "Elige una imagen PNG, JPG o WebP de hasta 2 MB.",
                          );
                          e.target.value = "";
                          return;
                        }
                        setArchivo(f || null);
                        setSucio(true);
                      }}
                    />
                  </label>
                  <label>
                    Enlace de imagen (opcional)
                    <input
                      maxLength={2048}
                      value={form.imagenUrl}
                      placeholder="https://…"
                      onChange={(e) => actualizar("imagenUrl", e.target.value)}
                    />
                  </label>
                </div>
                {(preview || form.imagenUrl) && (
                  <div className="bus-imagen-preview">
                    <img src={preview || form.imagenUrl} alt="Imagen del bus" />
                    <button
                      type="button"
                      className="btn"
                      onClick={() => {
                        setArchivo(null);
                        actualizar("imagenUrl", "");
                      }}
                    >
                      Quitar imagen
                    </button>
                  </div>
                )}
                <h3>Comodidades (opcionales)</h3>
                <div className="ff-actions">
                  {comodidades.map((c) => (
                    <label className="ff-check" key={c.codigo}>
                      <input
                        type="checkbox"
                        checked={form.comodidades.includes(c.codigo)}
                        onChange={(e) =>
                          actualizar(
                            "comodidades",
                            e.target.checked
                              ? [...form.comodidades, c.codigo]
                              : form.comodidades.filter((k) => k !== c.codigo),
                          )
                        }
                      />
                      {c.nombre}
                    </label>
                  ))}
                </div>
              </fieldset>
            </form>
          )}
          {paso === 1 && (
            <PlanoBusLego
              bus={busPlano}
              valor={plano}
              categorias={categorias}
              disabled={guardando}
              onCapacidadChange={aceptarCapacidad}
              onCapacidadSolicitada={(v) => actualizar("capacidad", v)}
              onChange={(v, opciones) => {
                setPlano(v);
                if (opciones?.ajustarCapacidad)
                  aceptarCapacidad(v.asientos.length);
                else if (Number.isInteger(opciones?.capacidad))
                  aceptarCapacidad(opciones.capacidad);
                setSucio(true);
                setError("");
              }}
            />
          )}
          {paso === 2 && (
            <section>
              <h3>Chofer y personal del bus</h3>
              <p>
                Este paso es opcional. Puedes crear el bus sin personal y
                asignarlo después desde «Editar».
              </p>
              {!integrantes.length && (
                <p className="ff-card">
                  Todavía no hay choferes o ayudantes habilitados en esta
                  cooperativa.
                </p>
              )}
              <div className="bus-personal-columnas">
                {["CHOFER", "AYUDANTE"].map((rol) => (
                  <SelectorPersonalBus
                    key={rol}
                    rol={rol}
                    integrantes={integrantes}
                    seleccionados={seleccionados}
                    busId={id}
                    guardando={guardando}
                    onSeleccionar={seleccionarPersonal}
                  />
                ))}
              </div>
              {historial.length > 0 && (
                <details className="ff-card">
                  <summary>Historial de asignaciones</summary>
                  {historial.map((h) => (
                    <p key={h.id}>
                      {h.nombres} {h.apellidos} · {h.puesto} ·{" "}
                      {h.retirado_en ? "Retirado" : "Asignación actual"} ·{" "}
                      {new Date(h.asignado_en).toLocaleDateString("es-EC")}
                    </p>
                  ))}
                </details>
              )}
            </section>
          )}
          <footer className="bus-asistente-pie">
            <button
              type="button"
              className="btn"
              disabled={guardando}
              onClick={cerrar}
            >
              Cancelar
            </button>
            <div className="ff-actions">
              {paso > 0 && (
                <button
                  type="button"
                  className="btn"
                  disabled={guardando}
                  onClick={() => ir(paso - 1)}
                >
                  Anterior
                </button>
              )}
              {paso < 2 ? (
                <button
                  type="button"
                  className="btn btn-oscuro"
                  disabled={guardando}
                  onClick={() => ir(paso + 1)}
                >
                  Siguiente →
                </button>
              ) : (
                <button
                  type="button"
                  className="btn btn-oscuro"
                  disabled={guardando}
                  onClick={guardar}
                >
                  {guardando
                    ? "Guardando…"
                    : id
                      ? "Guardar todos los cambios"
                      : "Crear bus"}
                </button>
              )}
            </div>
          </footer>
        </>
      )}
    </Dialogo>
  );
}
