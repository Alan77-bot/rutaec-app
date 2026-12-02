-- CDCA-42 / PUB-01: no duplica cupos ni cambia el contrato PUB-03.
BEGIN;
CREATE TABLE IF NOT EXISTS rutaec.publicidad_selecciones_historial (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 cooperativa_id uuid NOT NULL,
 frecuencia_id uuid NOT NULL,
 actor_id uuid NOT NULL REFERENCES rutaec.usuarios(id),
 seleccionada boolean NOT NULL,
 permiso_snapshot jsonb NOT NULL,
 creado_en timestamptz NOT NULL DEFAULT clock_timestamp(),
 FOREIGN KEY(frecuencia_id,cooperativa_id) REFERENCES rutaec.frecuencias(id,cooperativa_id)
);
CREATE INDEX IF NOT EXISTS publicidad_selecciones_historial_coop_fecha ON rutaec.publicidad_selecciones_historial(cooperativa_id,creado_en DESC);
COMMIT;
