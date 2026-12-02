-- CDCA-31 / PUB-03. Aplicar después de rutaec_schema.sql; no requiere flota ni valoraciones.
BEGIN;
CREATE TABLE IF NOT EXISTS rutaec.publicidad_cupos (
 cooperativa_id uuid PRIMARY KEY REFERENCES rutaec.cooperativas(id),
 modalidad text NOT NULL CHECK(modalidad IN ('LIMITADA','TODAS')),
 cupo integer NOT NULL CHECK(cupo BETWEEN 0 AND 10000),
 habilitada boolean NOT NULL DEFAULT false,
 desde date NOT NULL, hasta date NOT NULL CHECK(hasta>=desde),
 version integer NOT NULL DEFAULT 1,
 actualizado_por uuid NOT NULL REFERENCES rutaec.usuarios(id),
 actualizado_en timestamptz NOT NULL DEFAULT clock_timestamp()
);
CREATE TABLE IF NOT EXISTS rutaec.publicidad_selecciones (
 cooperativa_id uuid NOT NULL REFERENCES rutaec.cooperativas(id),
 frecuencia_id uuid NOT NULL,
 seleccionado_por uuid NOT NULL REFERENCES rutaec.usuarios(id),
 seleccionado_en timestamptz NOT NULL DEFAULT clock_timestamp(),
 PRIMARY KEY(cooperativa_id,frecuencia_id),
 FOREIGN KEY(frecuencia_id,cooperativa_id) REFERENCES rutaec.frecuencias(id,cooperativa_id)
);
CREATE TABLE IF NOT EXISTS rutaec.publicidad_cupos_historial (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 cooperativa_id uuid NOT NULL REFERENCES rutaec.cooperativas(id),
 anterior jsonb, nuevo jsonb NOT NULL,
 actor_id uuid NOT NULL REFERENCES rutaec.usuarios(id),
 creado_en timestamptz NOT NULL DEFAULT clock_timestamp()
);
CREATE OR REPLACE FUNCTION rutaec.validar_cupo_publicidad() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE usados integer;
BEGIN
 IF TG_OP='UPDATE' AND NEW.cooperativa_id<>OLD.cooperativa_id THEN RAISE EXCEPTION 'No trasladar cupos entre cooperativas'; END IF;
 SELECT count(*) INTO usados FROM rutaec.publicidad_selecciones WHERE cooperativa_id=NEW.cooperativa_id;
 IF NEW.modalidad='LIMITADA' AND NEW.cupo<usados THEN RAISE EXCEPTION 'Retira primero las frecuencias sobrantes antes de reducir el cupo' USING ERRCODE='23514'; END IF;
 RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS validar_cupo_publicidad ON rutaec.publicidad_cupos;
CREATE TRIGGER validar_cupo_publicidad BEFORE INSERT OR UPDATE ON rutaec.publicidad_cupos FOR EACH ROW EXECUTE FUNCTION rutaec.validar_cupo_publicidad();
CREATE OR REPLACE FUNCTION rutaec.historial_cupo_publicidad() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 INSERT INTO rutaec.publicidad_cupos_historial(cooperativa_id,anterior,nuevo,actor_id)
 VALUES(NEW.cooperativa_id,CASE WHEN TG_OP='UPDATE' THEN to_jsonb(OLD) ELSE NULL END,to_jsonb(NEW),NEW.actualizado_por);
 RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS historial_cupo_publicidad ON rutaec.publicidad_cupos;
CREATE TRIGGER historial_cupo_publicidad AFTER INSERT OR UPDATE ON rutaec.publicidad_cupos FOR EACH ROW EXECUTE FUNCTION rutaec.historial_cupo_publicidad();
CREATE OR REPLACE FUNCTION rutaec.validar_seleccion_publicidad() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE permiso record; usados integer;
BEGIN
 IF TG_OP='UPDATE' THEN RAISE EXCEPTION 'Sustituye la selección mediante retirar y añadir en una transacción'; END IF;
 SELECT * INTO permiso FROM rutaec.publicidad_cupos WHERE cooperativa_id=NEW.cooperativa_id FOR UPDATE;
 IF NOT FOUND OR NOT permiso.habilitada OR (clock_timestamp() AT TIME ZONE 'America/Guayaquil')::date NOT BETWEEN permiso.desde AND permiso.hasta THEN
  RAISE EXCEPTION 'La cooperativa no tiene publicidad vigente' USING ERRCODE='23514'; END IF;
 IF NOT EXISTS(SELECT 1 FROM rutaec.frecuencias f JOIN rutaec.cooperativas c ON c.id=f.cooperativa_id WHERE f.id=NEW.frecuencia_id AND f.cooperativa_id=NEW.cooperativa_id AND f.activa AND c.activa) THEN
  RAISE EXCEPTION 'Frecuencia inactiva o ajena a la cooperativa' USING ERRCODE='23514'; END IF;
 IF permiso.modalidad='TODAS' THEN RAISE EXCEPTION 'La modalidad Todas incluye automáticamente las frecuencias; no necesita selección manual'; END IF;
 SELECT count(*) INTO usados FROM rutaec.publicidad_selecciones WHERE cooperativa_id=NEW.cooperativa_id AND frecuencia_id<>NEW.frecuencia_id;
 IF usados>=permiso.cupo THEN RAISE EXCEPTION 'No tienes cupos para tantas frecuencias destacadas' USING ERRCODE='23514'; END IF;
 RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS validar_seleccion_publicidad ON rutaec.publicidad_selecciones;
CREATE TRIGGER validar_seleccion_publicidad BEFORE INSERT OR UPDATE ON rutaec.publicidad_selecciones FOR EACH ROW EXECUTE FUNCTION rutaec.validar_seleccion_publicidad();
CREATE OR REPLACE VIEW rutaec.v_publicidad_frecuencias AS
 SELECT p.cooperativa_id,f.id AS frecuencia_id,p.modalidad,p.desde,p.hasta
 FROM rutaec.publicidad_cupos p JOIN rutaec.cooperativas c ON c.id=p.cooperativa_id
 JOIN rutaec.frecuencias f ON f.cooperativa_id=p.cooperativa_id
 WHERE p.habilitada AND c.activa AND f.activa
 AND (clock_timestamp() AT TIME ZONE 'America/Guayaquil')::date BETWEEN p.desde AND p.hasta
 AND (p.modalidad='TODAS' OR EXISTS(SELECT 1 FROM rutaec.publicidad_selecciones s WHERE s.cooperativa_id=p.cooperativa_id AND s.frecuencia_id=f.id));

-- Las retiradas también coordinan con el permiso: pueden hacerse aun vencido/deshabilitado.
CREATE OR REPLACE FUNCTION rutaec.bloquear_retiro_publicidad() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 PERFORM 1 FROM rutaec.publicidad_cupos WHERE cooperativa_id=OLD.cooperativa_id FOR UPDATE;
 RETURN OLD;
END $$;
DROP TRIGGER IF EXISTS bloquear_retiro_publicidad ON rutaec.publicidad_selecciones;
CREATE TRIGGER bloquear_retiro_publicidad BEFORE DELETE ON rutaec.publicidad_selecciones
 FOR EACH ROW EXECUTE FUNCTION rutaec.bloquear_retiro_publicidad();
COMMIT;
