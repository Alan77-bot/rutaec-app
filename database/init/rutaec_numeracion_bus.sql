-- CDCA-29: aplicar después de CDCA-27/28/30.
BEGIN;
-- Ámbitos nuevos sin alterar los grupos históricos ni sus referencias.
ALTER TABLE rutaec.grupos_buses DROP CONSTRAINT IF EXISTS grupos_buses_tipo_check;
ALTER TABLE rutaec.grupos_buses ADD CONSTRAINT grupos_buses_tipo_check
 CHECK(tipo IN ('LARGA_DISTANCIA','CANTONAL','LOCAL','PROVINCIAL','REGIONAL'));
-- El número se reserva al abrir el formulario y no cambia al guardar.
CREATE TABLE IF NOT EXISTS rutaec.reservas_numeracion_bus (
 id uuid PRIMARY KEY,
 cooperativa_id uuid NOT NULL REFERENCES rutaec.cooperativas(id),
 usuario_id uuid NOT NULL REFERENCES rutaec.usuarios(id),
 numero_unidad text NOT NULL,
 bus_id uuid REFERENCES rutaec.buses(id),
 creado_en timestamptz NOT NULL DEFAULT clock_timestamp(),
 UNIQUE(cooperativa_id,numero_unidad)
);
COMMIT;
