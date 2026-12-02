-- CDCA-28. Aplicar después de rutaec_categorias_asiento.sql (CDCA-27).
BEGIN;
CREATE TABLE IF NOT EXISTS rutaec.planos_bus (
 bus_id uuid PRIMARY KEY,
 cooperativa_id uuid NOT NULL,
 configuraciones jsonb NOT NULL CHECK (jsonb_typeof(configuraciones)='array'),
 version integer NOT NULL DEFAULT 1,
 actualizado_por uuid NOT NULL REFERENCES rutaec.usuarios(id),
 actualizado_en timestamptz NOT NULL DEFAULT clock_timestamp(),
 FOREIGN KEY(bus_id,cooperativa_id) REFERENCES rutaec.buses(id,cooperativa_id)
);
COMMIT;
