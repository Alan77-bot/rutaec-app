import { test } from "node:test";
import assert from "node:assert/strict";
import {
  renumerarPlano,
  inferirPlano,
  validarBorrador,
  editarCelda,
} from "../src/modules/cooperativas/plano.flexible.js";
import { generarAsientos } from "../src/modules/cooperativas/asientos.distribucion.js";
test("vacío real elimina asiento sin crear uno inactivo y se conserva como geometría", () => {
  const planos = [{ piso: 1, filas: 2, columnas: 5, pasillo: 3, espacios: [] }];
  let data = {
    asientos: generarAsientos(8, planos),
    planos,
    piso: 1,
    fila: 1,
    columna: 1,
    categoria: "NORMAL",
  };
  const result = editarCelda({ ...data, herramienta: "VACIO" });
  assert.equal(result.asientos.length, 7);
  assert.equal(result.planos[0].espacios[0].tipo, "VACIO");
  const next = editarCelda({ ...data, ...result, herramienta: "ASIENTO" });
  assert.equal(next.asientos.length, 8);
  assert.equal(next.planos[0].espacios.length, 0);
  assert.equal(
    validarBorrador(next.asientos, next.planos, { pisos: 1, capacidad: 8 })
      .length,
    0,
  );
});
test("generación flexible respeta primera fila única y última fila completa", () => {
  const plano = [
    {
      piso: 1,
      filas: 2,
      columnas: 5,
      pasillo: 0,
      espacios: [1, 2, 3, 4].map((columna) => ({
        fila: 1,
        columna,
        tipo: "VACIO",
      })),
    },
  ];
  const a = generarAsientos(6, plano);
  assert.equal(a[0].numero, "1");
  assert.equal(a[0].columna, 5);
  assert.equal(a.filter((x) => x.fila === 2).length, 5);
  assert.deepEqual(validarBorrador(a, plano, { pisos: 1, capacidad: 6 }), []);
});
test("no inventa pasillo sobre una columna ocupada e identifica colisiones al renumerar/mover", () => {
  const a = { numero: "1", piso: 1, fila: 1, columna: 3, activo: true };
  assert.equal(inferirPlano({ pisos: 1, capacidad: 1 }, [a])[0].pasillo, 0);
  assert.ok(
    validarBorrador(
      [a, { ...a }],
      inferirPlano({ pisos: 1, capacidad: 2 }, [a]),
      { pisos: 1, capacidad: 2 },
    ).length > 0,
  );
});
test("baño y escalera son espacios persistibles no vendibles", () => {
  let data = {
    asientos: [],
    planos: [{ piso: 1, filas: 2, columnas: 5, pasillo: 3, espacios: [] }],
    piso: 1,
    fila: 1,
    columna: 1,
  };
  const result = editarCelda({ ...data, herramienta: "BANO" });
  const serialized = JSON.parse(JSON.stringify(result));
  assert.equal(serialized.planos[0].espacios[0].tipo, "BANO");
  assert.equal(serialized.asientos.length, 0);
  assert.throws(() =>
    editarCelda({ ...data, columna: 3, herramienta: "ASIENTO" }),
  );
});

test('renumera consecutivamente al mover o retirar sin dejar huecos',()=>{
 const a=[{numero:'41',piso:1,fila:1,columna:5},{numero:'5',piso:1,fila:2,columna:2},{numero:'4',piso:1,fila:2,columna:1}];
 assert.deepEqual(renumerarPlano({asientos:a}).asientos.map(x=>[x.numero,x.columna]),[['1',5],['2',1],['3',2]]);
});
