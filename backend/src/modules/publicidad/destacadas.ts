// PUB-04 · Frecuencias destacadas (lectura pública).
//
// Consume la vista rutaec.v_publicidad_frecuencias de PUB-03 (CDCA-31, database/init/rutaec_publicidad.sql).
// La vista ya aplica habilitación, vigencia (America/Guayaquil), cooperativa y frecuencia activas,
// modalidad TODAS y selección manual; los triggers de PUB-03 impiden superar el cupo.
// Este módulo solo lee: no fija precios ni gestiona pagos. Ver docs/api/publicidad.md.

export type FilaDestacada = {
  frecuencia_id: string;
  codigo: string;
  cooperativa_id: string;
  cooperativa: string;
  logo_archivo_id: string | null;
  ruta: string;
  origen: string;
  destino: string;
  hora_salida: string;
  dias: number[];
};

export type FrecuenciaDestacada = {
  frecuenciaId: string;
  codigo: string;
  cooperativa: { id: string; nombre: string; logo: string | null };
  ruta: string;
  origen: string;
  destino: string;
  horaSalida: string;
  diasOperacion: number[];
  etiqueta: "Publicidad";
};

// Política:
// - La vista de PUB-03 decide qué frecuencias son publicidad efectiva (cupo, vigencia, TODAS).
// - Una frecuencia aparece una sola vez, sin multiplicarse por días ni por salidas.
// - Orden predecible por cooperativa y hora; no depende de pagos.
export function construirDestacadas(filas: FilaDestacada[]): FrecuenciaDestacada[] {
  const vistas = new Set<string>();
  const resultado: FilaDestacada[] = [];

  for (const fila of filas) {
    if (vistas.has(fila.frecuencia_id)) continue;
    vistas.add(fila.frecuencia_id);
    resultado.push(fila);
  }

  return resultado
    .sort((a, b) => a.cooperativa.localeCompare(b.cooperativa) || a.hora_salida.localeCompare(b.hora_salida) || a.codigo.localeCompare(b.codigo))
    .map((f) => ({
      frecuenciaId: f.frecuencia_id,
      codigo: f.codigo,
      cooperativa: {
        id: f.cooperativa_id,
        nombre: f.cooperativa,
        logo: f.logo_archivo_id ? `/api/cooperativas/${f.cooperativa_id}/personalizacion/imagenes/${f.logo_archivo_id}` : null,
      },
      ruta: f.ruta,
      origen: f.origen,
      destino: f.destino,
      horaSalida: f.hora_salida,
      diasOperacion: [...f.dias].sort((a, b) => a - b),
      etiqueta: "Publicidad" as const,
    }));
}
