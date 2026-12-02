import {
  ESTILO_ACCESIBLE,
  ESTILO_NO_VENDIBLE,
  ESTILO_PREFERENCIAL,
  ESTILO_RETENIDO,
} from "./asientos.estilos";
import "./mapa-viaje.css";

const nombres = {
  BANO: "Baño",
  ESCALERA: "Escalera entre pisos",
  PUERTA: "Puerta",
  VACIO: "Espacio libre",
};
const simbolos = { BANO: "WC", ESCALERA: "⇅", PUERTA: "⇥" };
const colorValido = (valor) => /^#[0-9a-f]{6}$/i.test(valor || "");
function descripcion(a) {
  return [
    `Asiento ${a.numero}`,
    a.categoria_nombre || a.categoria,
    a.precio == null ? "Sin tarifa disponible" : `$${a.precio.toFixed(2)}`,
    a.categoria_condiciones,
    a.accesible ? "Accesible" : null,
    a.preferencial ? "Preferencial" : null,
    a.estado === "OCUPADO"
      ? "Ocupado"
      : a.estado === "RETENIDO"
        ? "Reservado por otra persona"
        : a.estado === "NO_VENDIBLE"
          ? "No disponible"
          : null,
  ]
    .filter(Boolean)
    .join(" · ");
}
function estilo(a, seleccionado) {
  const propio =
    a.estado === "LIBRE" && !seleccionado && colorValido(a.categoria_color)
      ? {
          borderColor: a.categoria_color,
          color: a.categoria_color,
          backgroundColor: a.categoria_color + "18",
        }
      : {};
  return {
    ...propio,
    ...(a.estado === "RETENIDO" ? ESTILO_RETENIDO : {}),
    ...(a.estado === "NO_VENDIBLE" ? ESTILO_NO_VENDIBLE : {}),
    ...(a.accesible ? ESTILO_ACCESIBLE : {}),
    ...(!a.accesible && a.preferencial ? ESTILO_PREFERENCIAL : {}),
  };
}
function inferir(asientos) {
  return [...new Set(asientos.map((a) => a.piso))]
    .sort((a, b) => a - b)
    .map((piso) => {
      const lista = asientos.filter((a) => a.piso === piso);
      return {
        piso,
        filas: Math.max(1, ...lista.map((a) => a.fila)),
        columnas: Math.max(1, ...lista.map((a) => a.columna)),
        pasillo: 0,
        espacios: [],
        asientoAyudante: false,
      };
    });
}
export default function MapaAsientos({
  asientos,
  plano = null,
  elegidos,
  onElegir,
  onNoDisponible,
}) {
  // Una geometría ausente se infiere exclusivamente de los asientos del viaje.
  const configuraciones = plano?.configuraciones?.length
    ? plano.configuraciones
    : inferir(asientos);
  return (
    <div className="mapa-viaje-completo">
      {plano?.origen === "ASIENTOS_HISTORICOS" && (
        <p className="mapa-viaje-nota">
          Viaje anterior: se muestran sus asientos registrados. No se dispone
          del detalle histórico de baño, escaleras ni cabina.
        </p>
      )}
      <div
        className="mapa mapa-viaje-pisos"
        role="group"
        aria-label="Distribución del viaje"
      >
        {[...configuraciones]
          .sort((a, b) => a.piso - b.piso)
          .map((c) => {
            const asientosPiso = asientos.filter((a) => a.piso === c.piso);
            const porPosicion = new Map(
              asientosPiso.map((a) => [`${a.fila}-${a.columna}`, a]),
            );
            const espacios = new Map(
              (c.espacios || []).map((e) => [`${e.fila}-${e.columna}`, e]),
            );
            const anterior =
              (plano?.origen === "ASIENTOS_HISTORICOS" || !plano) &&
              c.columnas === 4;
            const columnas = Math.max(
              c.columnas,
              ...asientosPiso.map((a) => a.columna),
            );
            const filas = Math.max(c.filas, ...asientosPiso.map((a) => a.fila));
            return (
              <div className="mapa-viaje-scroll" key={c.piso}>
                <section
                  className="piso mapa-viaje-piso"
                  aria-label={`Piso ${c.piso}`}
                >
                  {configuraciones.length > 1 && <h5>Piso {c.piso}</h5>}
                  <div className="mapa-viaje-cabina">
                    {c.piso === 1 && plano?.origen === "PLANO_BUS" ? (
                      <>
                        <span>
                          <b aria-hidden="true">◎</b>
                          <small>Conductor</small>
                        </span>
                        {c.asientoAyudante ? (
                          <span>
                            <b aria-hidden="true">▣</b>
                            <small>Ayudante</small>
                          </span>
                        ) : (
                          <span aria-hidden="true" />
                        )}
                        <span>
                          <b aria-hidden="true">▤</b>
                          <small>Gradas de ingreso</small>
                        </span>
                      </>
                    ) : (
                      <span>Frente del bus</span>
                    )}
                  </div>
                  <div
                    className="mapa-viaje-cuadricula"
                    style={{
                      gridTemplateColumns: anterior
                        ? "44px 44px 18px 44px 44px"
                        : `repeat(${columnas},44px)`,
                    }}
                  >
                    {Array.from({ length: filas }, (_, f) =>
                      Array.from({ length: columnas }, (_, col) => {
                        const fila = f + 1,
                          columna = col + 1,
                          k = `${fila}-${columna}`,
                          a = porPosicion.get(k),
                          e = espacios.get(k);
                        const sitio = {
                          gridRow: fila,
                          gridColumn:
                            anterior && columna >= 3 ? columna + 1 : columna,
                        };
                        if (a) {
                          const seleccionado = elegidos.includes(a.id),
                            disponible =
                              a.estado === "LIBRE" && a.precio != null;
                          return (
                            <span
                              key={k}
                              className="mapa-viaje-celda"
                              style={sitio}
                            >
                              <button
                                type="button"
                                className={`asiento ${a.categoria === "VIP" ? "vip" : "normal"} ${!disponible ? "ocupado" : ""} ${seleccionado ? "sel" : ""}`}
                                style={estilo(a, seleccionado)}
                                aria-pressed={seleccionado}
                                aria-disabled={!disponible}
                                aria-label={
                                  descripcion(a) +
                                  (seleccionado ? " · Seleccionado" : "")
                                }
                                title={descripcion(a)}
                                onClick={() =>
                                  disponible ? onElegir(a) : onNoDisponible?.(a)
                                }
                              >
                                {a.numero}
                              </button>
                            </span>
                          );
                        }
                        if (e && e.tipo !== "VACIO") {
                          const previo = espacios.get(`${fila}-${columna - 1}`);
                          if (previo?.tipo === e.tipo) return null;
                          let ancho = 1;
                          while (
                            espacios.get(`${fila}-${columna + ancho}`)?.tipo ===
                            e.tipo
                          )
                            ancho++;
                          return (
                            <span
                              key={k}
                              className="mapa-viaje-elemento"
                              style={{
                                ...sitio,
                                gridColumn: `${sitio.gridColumn} / span ${ancho}`,
                              }}
                              role="img"
                              aria-label={nombres[e.tipo] || e.tipo}
                            >
                              <b aria-hidden="true">
                                {simbolos[e.tipo] || "·"}
                              </b>
                              <small>
                                {e.tipo === "ESCALERA"
                                  ? "Escalera"
                                  : nombres[e.tipo]}
                              </small>
                            </span>
                          );
                        }
                        return (
                          <span
                            key={k}
                            className="mapa-viaje-vacio"
                            style={sitio}
                            aria-hidden="true"
                          >
                            {columna === c.pasillo ||
                            (columna === 3 && columnas === 5 && fila < filas)
                              ? "·"
                              : ""}
                          </span>
                        );
                      }),
                    )}
                  </div>
                  <div className="mapa-viaje-posterior">Parte posterior</div>
                </section>
              </div>
            );
          })}
      </div>
    </div>
  );
}
