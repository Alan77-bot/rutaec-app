import "dotenv/config";
import { randomUUID } from "node:crypto";
import { access, constants, stat, statfs, unlink, writeFile } from "node:fs/promises";
import path from "node:path";
import { prisma } from "../src/lib/prisma.js";

// AD-E02 · Diagnóstico del almacenamiento de documentos. SOLO LECTURA sobre los datos:
// no borra, mueve ni regenera comprobantes, boletos ni documentos, y no toca pagos.
// La única escritura es un archivo de sonda temporal que se elimina al terminar.
//
//   npx tsx scripts/verificar-almacenamiento.ts
//
// Comprueba, para cada directorio persistente, que exista, que se pueda escribir y cuánto
// espacio libre queda; y cuántos archivos registrados en la base como DISPONIBLES faltan en disco.

const raiz = process.cwd();
const DIRECTORIOS = [
  { nombre: "comprobantes", ruta: process.env.COMPROBANTES_DIR ?? path.join(raiz, "storage", "comprobantes"), finalidad: "COMPROBANTE" },
  { nombre: "documentos de descuento", ruta: process.env.DOCUMENTOS_DIR ?? path.join(raiz, "storage", "documentos"), finalidad: "IDENTIDAD" },
  { nombre: "personalización", ruta: process.env.PERSONALIZACION_DIR ?? path.join("storage", "personalizacion"), finalidad: null },
] as const;

const MINIMO_LIBRE_MB = Number(process.env.ALMACENAMIENTO_MINIMO_MB ?? 200);
let fallos = 0;
const falla = (texto: string) => { fallos++; console.log(`  ✖ ${texto}`); };
const bien = (texto: string) => console.log(`  ✔ ${texto}`);

async function existe(ruta: string) {
  try { await access(ruta, constants.F_OK); return true; } catch { return false; }
}

for (const dir of DIRECTORIOS) {
  const ruta = path.resolve(dir.ruta);
  console.log(`\n${dir.nombre}: ${ruta}`);

  try {
    if (!(await stat(ruta)).isDirectory()) {
      falla("La ruta no es un directorio. Revisa el montaje del volumen.");
      continue;
    }
  } catch {
    falla("Directorio ausente o inaccesible. Revisa montaje y permisos; el diagnóstico no lo crea.");
    continue;
  }

  const sonda = path.join(ruta, `.sonda-${randomUUID()}`);
  try { await writeFile(sonda, "ok", { flag: "wx" }); bien("Se puede escribir."); }
  catch (error) { falla(`No se puede escribir (${(error as NodeJS.ErrnoException).code ?? "error"}). Revisa permisos o espacio.`); }
  finally { await unlink(sonda).catch(() => undefined); }

  try {
    const fs = await statfs(ruta);
    const libreMb = Math.floor((Number(fs.bavail) * Number(fs.bsize)) / 1024 / 1024);
    (libreMb >= MINIMO_LIBRE_MB ? bien : falla)(`Espacio libre: ${libreMb} MB (mínimo ${MINIMO_LIBRE_MB} MB).`);
  } catch { falla("No se pudo consultar el espacio libre."); }

  if (!dir.finalidad) continue;
  const filas = await prisma.archivos.findMany({ where: { finalidad: dir.finalidad, estado: "DISPONIBLE" }, select: { objeto_clave: true } });
  let faltan = 0;
  for (const fila of filas) if (!(await existe(path.resolve(ruta, fila.objeto_clave)))) faltan++;
  (faltan === 0 ? bien : falla)(`Archivos registrados: ${filas.length}; faltan en disco: ${faltan}.`);
}

await prisma.$disconnect();
console.log(fallos ? `\nResultado: ${fallos} problema(s). No reintentes cobros ni regeneres documentos: sigue el procedimiento de docs/09_cambio_emergencia_almacenamiento.md.` : "\nResultado: almacenamiento correcto.");
process.exit(fallos ? 1 : 0);
