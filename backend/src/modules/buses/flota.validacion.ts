export class ErrorFlota extends Error {
  constructor(
    public estado: number,
    mensaje: string,
  ) {
    super(mensaje);
  }
}
export function exigir(ok: unknown, mensaje: string, estado = 400): asserts ok {
  if (!ok) throw new ErrorFlota(estado, mensaje);
}
export const UUID_FLOTA =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export type AsientoFlota = {
  numero: string;
  piso: number;
  fila: number;
  columna: number;
  categoria: string;
  preferencial: boolean;
  accesible: boolean;
  activo: boolean;
};
export type PisoFlota = {
  piso: number;
  filas: number;
  columnas: number;
  pasillo: number;
  asientoAyudante?: boolean;
  espacios: { fila: number; columna: number; tipo: string }[];
};
const entero = (n: unknown, min: number, max: number) =>
  Number.isInteger(n) && Number(n) >= min && Number(n) <= max;
export function validarCategoria(x: any) {
  exigir(
    x && typeof x === "object" && !Array.isArray(x),
    "Categoría inválida.",
  );
  exigir(
    typeof x.codigo === "string" && /^[A-Z][A-Z0-9_]{0,29}$/.test(x.codigo),
    "Código: letras mayúsculas, números o guion bajo (hasta 30).",
  );
  exigir(
    typeof x.nombre === "string" &&
      x.nombre.trim().length > 0 &&
      x.nombre.trim().length <= 60,
    "Nombre obligatorio, hasta 60 caracteres.",
  );
  exigir(
    typeof x.color === "string" && /^#[0-9a-fA-F]{6}$/.test(x.color),
    "Selecciona un color válido.",
  );
  exigir(typeof x.activa === "boolean", "Estado inválido.");
  exigir(
    x.condiciones === undefined ||
      (typeof x.condiciones === "string" &&
        x.condiciones.trim().length <= 2000),
    "Las condiciones deben tener hasta 2000 caracteres.",
  );
  return {
    codigo: x.codigo,
    nombre: x.nombre.trim(),
    color: x.color,
    activa: x.activa,
    condiciones: x.condiciones?.trim() ?? "",
  };
}
export function validarPlano(
  asientos: any,
  configuraciones: any,
  pisos: number,
  capacidad: number,
): { asientos: AsientoFlota[]; configuraciones: PisoFlota[] } {
  exigir(
    Array.isArray(asientos) && asientos.length === capacidad,
    `Se requieren exactamente ${capacidad} asientos.`,
  );
  exigir(
    Array.isArray(configuraciones) && configuraciones.length === pisos,
    "Configura todos los pisos del bus.",
  );
  const planos = new Map<number, PisoFlota>();
  for (const c of configuraciones) {
    exigir(
      c &&
        entero(c.piso, 1, pisos) &&
        !planos.has(c.piso) &&
        entero(c.filas, 1, 100) &&
        entero(c.columnas, 1, 5) &&
        entero(c.pasillo, 0, c.columnas),
      "Dimensiones inválidas o pisos duplicados.",
    );
    exigir(
      c.asientoAyudante === undefined || typeof c.asientoAyudante === "boolean",
      "La opción del asiento de ayudante debe ser válida.",
    );
    exigir(
      !c.asientoAyudante || c.piso === 1,
      "El asiento auxiliar del ayudante pertenece a la cabina del primer piso.",
    );
    exigir(
      Array.isArray(c.espacios) && c.espacios.length <= 2000,
      "Espacios inválidos.",
    );
    const ocupadas = new Set<string>();
    for (const e of c.espacios) {
      exigir(
        e &&
          entero(e.fila, 1, c.filas) &&
          entero(e.columna, 1, c.columnas) &&
          e.columna !== c.pasillo &&
          ["VACIO", "ESCALERA", "BANO", "PUERTA"].includes(e.tipo),
        "Espacio fuera del plano o sobre el pasillo.",
      );
      const k = e.fila + "-" + e.columna;
      exigir(
        pisos > 1 || e.tipo !== "ESCALERA",
        "Un bus de un piso no puede tener escaleras entre pisos.",
      );
      exigir(
        e.tipo === "VACIO" ||
          c.columnas < 3 ||
          e.columna !== 3 ||
          e.fila === c.filas,
        "El pasillo central debe permanecer libre antes de la última fila.",
      );
      exigir(!ocupadas.has(k), "Espacios duplicados.");
      ocupadas.add(k);
    }
    planos.set(c.piso, c);
  }
  const numeros = new Set<string>(),
    posiciones = new Set<string>();
  const limpios = asientos.map((a: any) => {
    exigir(
      a &&
        typeof a.numero === "string" &&
        /^[A-Za-z0-9-]{1,20}$/.test(a.numero.trim()),
      "Número de asiento inválido.",
    );
    const c = planos.get(a.piso);
    exigir(
      c &&
        entero(a.fila, 1, c.filas) &&
        entero(a.columna, 1, c.columnas) &&
        a.columna !== c.pasillo &&
        !c.espacios.some((e) => e.fila === a.fila && e.columna === a.columna),
      "Asiento fuera del plano o sobre un espacio reservado.",
    );
    exigir(
      c.columnas < 3 || a.columna !== 3 || a.fila === c.filas,
      "Solo la última fila puede tener un asiento en el centro; las demás deben dejar libre el pasillo.",
    );
    exigir(
      typeof a.categoria === "string" &&
        /^[A-Z][A-Z0-9_]{0,29}$/.test(a.categoria),
      "Categoría inválida.",
    );
    exigir(
      typeof a.preferencial === "boolean" &&
        typeof a.accesible === "boolean" &&
        a.activo === true,
      "Todos los asientos de la capacidad deben estar activos. Elimina la celda para representar un vacío.",
    );
    const numero = a.numero.trim().toUpperCase(),
      posicion = a.piso + "-" + a.fila + "-" + a.columna;
    exigir(
      !numeros.has(numero) && !posiciones.has(posicion),
      "Hay números o posiciones duplicados.",
    );
    numeros.add(numero);
    posiciones.add(posicion);
    return {
      numero,
      piso: a.piso,
      fila: a.fila,
      columna: a.columna,
      categoria: a.categoria,
      preferencial: a.preferencial,
      accesible: a.accesible,
      activo: true,
    };
  });
  const cantidades = new Map<string, number>();
  for (const a of limpios) {
    const c = planos.get(a.piso)!;
    const fila = `${a.piso}-${a.fila}`;
    const cantidad = (cantidades.get(fila) || 0) + 1;
    exigir(
      cantidad <= (a.fila === c.filas ? 5 : 4),
      "Solo la última fila puede tener cinco asientos.",
    );
    cantidades.set(fila, cantidad);
  }
  return { asientos: limpios.sort((a,b) => a.piso-b.piso || a.fila-b.fila || a.columna-b.columna).map((a,i) => ({...a,numero:String(i+1)})), configuraciones };
}
