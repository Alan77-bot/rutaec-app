import { test } from "node:test";
import assert from "node:assert/strict";
import { validarPlano, validarCategoria } from "./flota.validacion.js";
const bus = { pisos: 1, capacidad: 6 };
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
const asientos = [
  {
    numero: "1",
    piso: 1,
    fila: 1,
    columna: 5,
    categoria: "EJECUTIVO",
    preferencial: false,
    accesible: false,
    activo: true,
  },
  ...Array.from({ length: 5 }, (_, i) => ({
    numero: String(i + 2),
    piso: 1,
    fila: 2,
    columna: i + 1,
    categoria: "NORMAL",
    preferencial: false,
    accesible: false,
    activo: true,
  })),
];
test("un asiento en primera fila y cinco al fondo, sin numeración ligada a columnas", () => {
  assert.equal(
    validarPlano(asientos, plano, bus.pisos, bus.capacidad).asientos.length,
    6,
  );
});
test("rechaza números y posiciones repetidos, pasillos y espacios ocupados", () => {
  for (const change of [
    { numero: "1" },
    { fila: 1, columna: 5 },
    { fila: 1, columna: 1 },
  ]) {
    const copy = structuredClone(asientos);
    copy[1] = { ...copy[1], ...change };
    assert.throws(() => validarPlano(copy, plano, 1, 6));
  }
  assert.throws(() =>
    validarPlano(asientos, [{ ...plano[0], pasillo: 5 }], 1, 6),
  );
});
test("rechaza dimensión inexistente, fracciones y activos falsos", () => {
  assert.throws(() =>
    validarPlano(asientos, [{ ...plano[0], filas: 1.5 }], 1, 6),
  );
  assert.throws(() => validarPlano(asientos, plano, 2, 6));
  const copy = structuredClone(asientos);
  copy[0].activo = false;
  assert.throws(() => validarPlano(copy, plano, 1, 6));
});
test("categorías personalizadas con código estable y nombre/color propios", () => {
  assert.equal(
    validarCategoria({
      codigo: "EJECUTIVO",
      nombre: "Ejecutivo",
      color: "#135a69",
      activa: true,
    }).codigo,
    "EJECUTIVO",
  );
  assert.throws(() =>
    validarCategoria({
      codigo: "malo",
      nombre: "Ejecutivo",
      color: "red",
      activa: true,
    }),
  );
});

test('el servidor asigna números consecutivos por posición',()=>{
 const a=asientos.map((x,i)=>({...x,numero:String(41+i)}));
 assert.deepEqual(validarPlano(a,plano,1,6).asientos.map(x=>x.numero),['1','2','3','4','5','6']);
});
test('un bus de un piso no permite escalera hacia otro piso',()=>{
 const p=structuredClone(plano);p[0].espacios[0].tipo='ESCALERA';
 assert.throws(()=>validarPlano(asientos,p,1,6));
});
