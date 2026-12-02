// El plano guarda geometría; los asientos son únicamente las celdas vendibles.
export function renumerarPlano(valor) {
  return {
    ...valor,
    asientos: [...valor.asientos]
      .sort(
        (a, b) => a.piso - b.piso || a.fila - b.fila || a.columna - b.columna,
      )
      .map((a, i) => ({ ...a, numero: String(i + 1) })),
  };
}
export function inferirPlano(bus, asientos) {
  return Array.from({ length: bus.pisos }, (_, i) => {
    const piso = i + 1,
      lista = asientos.filter((a) => a.piso === piso),
      filas = Math.max(
        3,
        ...lista.map((a) => a.fila),
        Math.ceil(bus.capacidad / bus.pisos / 4),
      ),
      columnas = Math.max(5, ...lista.map((a) => a.columna));
    // No suponer un pasillo sobre una columna que ya tiene asientos históricos.
    const pasillo = lista.some((a) => a.columna === 3) ? 0 : 3;
    return { piso, filas, columnas, pasillo, espacios: [] };
  });
}
export function validarBorrador(asientos, planos, bus) {
  const problemas = [],
    numeros = new Set(),
    posiciones = new Set();
  if (asientos.length !== bus.capacidad)
    problemas.push(
      `Capacidad: se requieren ${bus.capacidad} asientos; hay ${asientos.length}.`,
    );
  if (
    planos.length !== bus.pisos ||
    new Set(planos.map((c) => c.piso)).size !== bus.pisos
  )
    problemas.push("Configura todos los pisos.");
  for (const c of planos) {
    if (
      c.asientoAyudante !== undefined &&
      typeof c.asientoAyudante !== "boolean"
    )
      problemas.push("La opción del asiento de ayudante debe ser válida.");
    if (c.asientoAyudante && c.piso !== 1)
      problemas.push(
        "El asiento auxiliar del ayudante pertenece a la cabina del primer piso.",
      );
    if (
      !Number.isInteger(c.filas) ||
      c.filas < 1 ||
      c.filas > 100 ||
      !Number.isInteger(c.columnas) ||
      c.columnas < 1 ||
      c.columnas > 5 ||
      !Number.isInteger(c.pasillo) ||
      c.pasillo < 0 ||
      c.pasillo > c.columnas
    )
      problemas.push(`Piso ${c.piso}: dimensiones inválidas.`);
    const esp = new Set();
    for (const e of c.espacios) {
      if (bus.pisos === 1 && e.tipo === "ESCALERA")
        problemas.push(
          "Un bus de un piso no puede tener escaleras entre pisos.",
        );
      if (
        e.tipo !== "VACIO" &&
        c.columnas >= 3 &&
        e.columna === 3 &&
        e.fila < c.filas
      )
        problemas.push(
          "El pasillo central debe permanecer libre antes de la última fila.",
        );
      const k = e.fila + "-" + e.columna;
      if (
        !Number.isInteger(e.fila) ||
        !Number.isInteger(e.columna) ||
        e.fila < 1 ||
        e.fila > c.filas ||
        e.columna < 1 ||
        e.columna > c.columnas ||
        e.columna === c.pasillo ||
        esp.has(k)
      )
        problemas.push(`Piso ${c.piso}: espacios especiales inválidos.`);
      esp.add(k);
    }
  }
  for (const a of asientos) {
    const c = planos.find((c) => c.piso === a.piso),
      n = String(a.numero).trim().toUpperCase(),
      k = `${a.piso}-${a.fila}-${a.columna}`;
    if (!/^[A-Z0-9-]{1,20}$/.test(n) || numeros.has(n))
      problemas.push(
        "Los números deben ser únicos y tener letras, números o guiones.",
      );
    numeros.add(n);
    if (c?.columnas >= 3 && a.columna === 3 && a.fila < c.filas)
      problemas.push(
        "Solo la última fila puede tener un asiento en el centro; las demás deben dejar libre el pasillo.",
      );
    if (
      !c ||
      !Number.isInteger(a.fila) ||
      !Number.isInteger(a.columna) ||
      a.fila < 1 ||
      a.fila > c.filas ||
      a.columna < 1 ||
      a.columna > c.columnas ||
      a.columna === c.pasillo ||
      c.espacios.some((e) => e.fila === a.fila && e.columna === a.columna) ||
      posiciones.has(k)
    )
      problemas.push(`Asiento ${n}: posición inválida, ocupada o reservada.`);
    posiciones.add(k);
    if (!a.activo)
      problemas.push(
        `Asiento ${n}: elimina su celda para dejar un espacio vacío.`,
      );
  }
  const cantidades = new Map();
  for (const a of asientos) {
    const c = planos.find((p) => p.piso === a.piso);
    if (!c) continue;
    const k = `${a.piso}-${a.fila}`,
      cantidad = (cantidades.get(k) || 0) + 1;
    cantidades.set(k, cantidad);
    if (cantidad > (a.fila === c.filas ? 5 : 4))
      problemas.push("Solo la última fila puede tener cinco asientos.");
  }
  return [...new Set(problemas)];
}
export function editarCelda({
  asientos,
  planos,
  piso,
  fila,
  columna,
  herramienta,
  categoria,
}) {
  const c = planos.find((c) => c.piso === piso);
  if (
    !c ||
    fila < 1 ||
    fila > c.filas ||
    columna < 1 ||
    columna > c.columnas ||
    columna === c.pasillo
  )
    throw Error("Selecciona una celda válida fuera del pasillo.");
  const resto = asientos.filter(
    (a) => !(a.piso === piso && a.fila === fila && a.columna === columna),
  );
  const espacios = c.espacios.filter(
    (e) => !(e.fila === fila && e.columna === columna),
  );
  if (herramienta === "ASIENTO") {
    const usados = new Set(resto.map((a) => String(a.numero)));
    let n = 1;
    while (usados.has(String(n))) n++;
    resto.push({
      numero: String(n),
      piso,
      fila,
      columna,
      categoria,
      accesible: false,
      preferencial: false,
      activo: true,
    });
  } else {
    if (!["VACIO", "ESCALERA", "BANO", "PUERTA"].includes(herramienta))
      throw Error("Herramienta inválida.");
    espacios.push({ fila, columna, tipo: herramienta });
  }
  return {
    asientos: resto,
    planos: planos.map((p) => (p.piso === piso ? { ...p, espacios } : p)),
  };
}
