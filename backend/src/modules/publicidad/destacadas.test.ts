import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { construirDestacadas, type FilaDestacada } from "./destacadas.js";

const fila = (cambios: Partial<FilaDestacada>): FilaDestacada => ({
  frecuencia_id: "f1",
  codigo: "F-001",
  cooperativa_id: "c1",
  cooperativa: "Santa",
  logo_archivo_id: null,
  ruta: "Quito - Ambato",
  origen: "Quito",
  destino: "Ambato",
  hora_salida: "08:00",
  dias: [5, 1, 3],
  ...cambios,
});

describe("frecuencias destacadas", () => {
  it("devuelve cada frecuencia una sola vez, con la etiqueta de publicidad y los días ordenados", () => {
    const r = construirDestacadas([fila({}), fila({})]);
    assert.equal(r.length, 1);
    assert.equal(r[0].etiqueta, "Publicidad");
    assert.deepEqual(r[0].diasOperacion, [1, 3, 5]);
    assert.equal(r[0].frecuenciaId, "f1");
  });

  it("sin filas efectivas no muestra nada", () => {
    assert.deepEqual(construirDestacadas([]), []);
  });

  it("ordena por cooperativa y luego por hora de salida", () => {
    const filas = [
      fila({ frecuencia_id: "c", codigo: "c", cooperativa_id: "c2", cooperativa: "Transandes", hora_salida: "06:00" }),
      fila({ frecuencia_id: "b", codigo: "b", hora_salida: "09:00" }),
      fila({ frecuencia_id: "a", codigo: "a", hora_salida: "07:00" }),
    ];
    assert.deepEqual(construirDestacadas(filas).map((x) => x.frecuenciaId), ["a", "b", "c"]);
  });

  it("no pierde frecuencias de cooperativas distintas", () => {
    const filas = [
      fila({ frecuencia_id: "a", codigo: "a" }),
      fila({ frecuencia_id: "x", codigo: "x", cooperativa_id: "c2", cooperativa: "Baños" }),
      fila({ frecuencia_id: "y", codigo: "y", cooperativa_id: "c2", cooperativa: "Baños" }),
    ];
    assert.deepEqual(construirDestacadas(filas).map((x) => x.frecuenciaId).sort(), ["a", "x", "y"]);
  });

  it("solo expone datos públicos y arma la URL del logotipo de la cooperativa", () => {
    const [r] = construirDestacadas([fila({ logo_archivo_id: "l1" })]);
    assert.equal(r.cooperativa.logo, "/api/cooperativas/c1/personalizacion/imagenes/l1");
    assert.deepEqual(Object.keys(r).sort(), ["codigo", "cooperativa", "diasOperacion", "etiqueta", "frecuenciaId", "horaSalida", "origen", "ruta", "destino"].sort());
  });
});
