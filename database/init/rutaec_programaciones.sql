-- CDCA-40: persistencia aditiva; no cambia viajes ni ventas anteriores.
BEGIN;
CREATE TABLE IF NOT EXISTS rutaec.programaciones (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 cooperativa_id uuid NOT NULL REFERENCES rutaec.cooperativas(id),
 grupo_id uuid NOT NULL,
 desde date NOT NULL, hasta date NOT NULL,
 estado text NOT NULL DEFAULT 'BORRADOR' CHECK(estado IN ('BORRADOR','PUBLICADA')),
 version integer NOT NULL DEFAULT 1 CHECK(version>0),
 clave_guardado uuid NOT NULL, clave_publicacion uuid,
 entrada jsonb NOT NULL, propuesta jsonb NOT NULL,
 creado_por uuid NOT NULL REFERENCES rutaec.usuarios(id),
 actualizado_por uuid NOT NULL REFERENCES rutaec.usuarios(id),
 creado_en timestamptz NOT NULL DEFAULT clock_timestamp(),
 actualizado_en timestamptz NOT NULL DEFAULT clock_timestamp(), publicado_en timestamptz,
 FOREIGN KEY(grupo_id,cooperativa_id) REFERENCES rutaec.grupos_buses(id,cooperativa_id),
 UNIQUE(id,cooperativa_id), UNIQUE(cooperativa_id,clave_guardado),
 UNIQUE(cooperativa_id,clave_publicacion), UNIQUE(grupo_id,desde,hasta),
 CHECK(hasta>=desde AND hasta-desde<31),
 CHECK((estado='BORRADOR' AND publicado_en IS NULL AND clave_publicacion IS NULL) OR
       (estado='PUBLICADA' AND publicado_en IS NOT NULL AND clave_publicacion IS NOT NULL))
);
CREATE TABLE IF NOT EXISTS rutaec.programacion_viajes (
 programacion_id uuid NOT NULL, cooperativa_id uuid NOT NULL,
 fecha date NOT NULL, posicion integer NOT NULL CHECK(posicion>=0 AND posicion<50),
 viaje_id uuid NOT NULL UNIQUE,
 PRIMARY KEY(programacion_id,fecha,posicion),
 FOREIGN KEY(programacion_id,cooperativa_id) REFERENCES rutaec.programaciones(id,cooperativa_id),
 FOREIGN KEY(viaje_id,cooperativa_id) REFERENCES rutaec.viajes(id,cooperativa_id)
);
CREATE OR REPLACE FUNCTION rutaec.proteger_programacion_publicada() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF OLD.estado='PUBLICADA' THEN RAISE EXCEPTION 'La programación publicada es de solo lectura'; END IF;
 IF TG_OP='DELETE' THEN RETURN OLD; END IF;
 RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS proteger_programacion_publicada ON rutaec.programaciones;
CREATE TRIGGER proteger_programacion_publicada BEFORE UPDATE OR DELETE ON rutaec.programaciones
 FOR EACH ROW EXECUTE FUNCTION rutaec.proteger_programacion_publicada();
COMMIT;
