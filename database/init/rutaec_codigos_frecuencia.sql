-- CDCA-35 / CC-02. Compatible con códigos legados; no renumera registros.
BEGIN;
LOCK TABLE rutaec.frecuencias IN SHARE ROW EXCLUSIVE MODE;
CREATE SEQUENCE IF NOT EXISTS rutaec.frecuencia_codigo_seq AS bigint START WITH 1 NO CYCLE;
DO $$
DECLARE maximo bigint; actual bigint;
BEGIN
  SELECT max(substring(codigo from 5)::bigint) INTO maximo
    FROM rutaec.frecuencias WHERE codigo ~ '^FRE-[0-9]{6,}$';
  SELECT last_value INTO actual FROM rutaec.frecuencia_codigo_seq;
  IF maximo IS NOT NULL AND maximo >= actual THEN
    PERFORM setval('rutaec.frecuencia_codigo_seq', maximo, true);
  END IF;
END $$;
CREATE UNIQUE INDEX IF NOT EXISTS frecuencias_codigo_automatico_key
  ON rutaec.frecuencias(codigo) WHERE codigo ~ '^FRE-[0-9]{6,}$';
CREATE OR REPLACE FUNCTION rutaec.siguiente_codigo_frecuencia() RETURNS text
LANGUAGE plpgsql AS $$
DECLARE numero bigint;
BEGIN
  numero := nextval('rutaec.frecuencia_codigo_seq');
  RETURN 'FRE-' || lpad(numero::text, greatest(6, length(numero::text)), '0');
END $$;
ALTER TABLE rutaec.frecuencias ALTER COLUMN codigo SET DEFAULT rutaec.siguiente_codigo_frecuencia();
CREATE OR REPLACE FUNCTION rutaec.conservar_codigo_frecuencia() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.codigo IS DISTINCT FROM OLD.codigo THEN
    RAISE EXCEPTION 'El código de frecuencia es permanente' USING ERRCODE='23514';
  END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS frecuencias_codigo_inmutable ON rutaec.frecuencias;
CREATE TRIGGER frecuencias_codigo_inmutable BEFORE UPDATE OF codigo ON rutaec.frecuencias
  FOR EACH ROW EXECUTE FUNCTION rutaec.conservar_codigo_frecuencia();
COMMIT;
