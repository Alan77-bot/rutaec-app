-- CDCA-37: aditivo, no recalcula ventas ni viajes previos.
BEGIN;
CREATE TABLE IF NOT EXISTS rutaec.tarifas_frecuencia (
 frecuencia_id uuid PRIMARY KEY, cooperativa_id uuid NOT NULL,
 base numeric(12,3) NOT NULL CHECK(base>0), tramos jsonb NOT NULL, porcentajes jsonb NOT NULL,
 fuente_normativa text NOT NULL, version integer NOT NULL DEFAULT 1 CHECK(version>0),
 actualizado_en timestamptz NOT NULL DEFAULT clock_timestamp(),
 FOREIGN KEY(frecuencia_id,cooperativa_id) REFERENCES rutaec.frecuencias(id,cooperativa_id)
);
CREATE UNIQUE INDEX IF NOT EXISTS tarifa_frecuencia_coop_key ON rutaec.tarifas_frecuencia(frecuencia_id,cooperativa_id);
ALTER TABLE rutaec.tarifas_viaje ADD COLUMN IF NOT EXISTS calculo_snapshot jsonb;
ALTER TABLE rutaec.detalle_compra ADD COLUMN IF NOT EXISTS tarifa_snapshot jsonb;
CREATE OR REPLACE FUNCTION rutaec.congelar_calculo_tarifa_detalle() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 SELECT calculo_snapshot INTO NEW.tarifa_snapshot FROM rutaec.tarifas_viaje WHERE id=NEW.tarifa_id;
 RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS zz_calculo_tarifa_detalle ON rutaec.detalle_compra;
CREATE TRIGGER zz_calculo_tarifa_detalle BEFORE INSERT ON rutaec.detalle_compra
 FOR EACH ROW EXECUTE FUNCTION rutaec.congelar_calculo_tarifa_detalle();
COMMIT;
