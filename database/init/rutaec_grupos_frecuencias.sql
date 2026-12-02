-- CDCA-36 / CC-03. No autoriza grupos automáticamente ni altera viajes existentes.
BEGIN;
CREATE TABLE IF NOT EXISTS rutaec.grupos_frecuencias (
  grupo_id uuid NOT NULL,
  frecuencia_id uuid NOT NULL,
  cooperativa_id uuid NOT NULL,
  creado_en timestamptz NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY (grupo_id, frecuencia_id),
  FOREIGN KEY (grupo_id, cooperativa_id) REFERENCES rutaec.grupos_buses(id, cooperativa_id),
  FOREIGN KEY (frecuencia_id, cooperativa_id) REFERENCES rutaec.frecuencias(id, cooperativa_id)
);
CREATE INDEX IF NOT EXISTS grupos_frecuencias_coop_idx ON rutaec.grupos_frecuencias(cooperativa_id);
CREATE INDEX IF NOT EXISTS grupos_frecuencias_frecuencia_idx ON rutaec.grupos_frecuencias(frecuencia_id);
CREATE OR REPLACE FUNCTION rutaec.verificar_grupo_frecuencia_viaje() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE grupo uuid; grupo_activo boolean;
BEGIN
  IF NEW.estado <> 'PUBLICADO' THEN RETURN NEW; END IF;
  IF TG_OP = 'UPDATE' THEN
    IF OLD.estado = 'PUBLICADO' AND NEW.bus_id = OLD.bus_id AND NEW.frecuencia_id = OLD.frecuencia_id
      AND NEW.cooperativa_id = OLD.cooperativa_id THEN RETURN NEW; END IF;
  END IF;
  SELECT b.grupo_id, g.activo INTO grupo, grupo_activo
    FROM rutaec.buses b JOIN rutaec.grupos_buses g ON g.id=b.grupo_id AND g.cooperativa_id=b.cooperativa_id
    WHERE b.id=NEW.bus_id AND b.cooperativa_id=NEW.cooperativa_id FOR SHARE OF g;
  IF grupo IS NULL OR NOT grupo_activo THEN
    RAISE EXCEPTION 'El grupo del bus no está activo' USING ERRCODE='23514';
  END IF;
  PERFORM 1 FROM rutaec.grupos_frecuencias gf JOIN rutaec.frecuencias f ON f.id=gf.frecuencia_id
    JOIN rutaec.rutas r ON r.id=f.ruta_id
    JOIN rutaec.resoluciones res ON res.id=f.resolucion_id
    JOIN rutaec.agenda_bus a ON a.id=NEW.agenda_id
    WHERE gf.grupo_id=grupo AND gf.frecuencia_id=NEW.frecuencia_id
      AND gf.cooperativa_id=NEW.cooperativa_id AND f.activa AND r.activa
      AND (a.inicio AT TIME ZONE f.zona_horaria)::date >= res.vigente_desde
      AND (res.vigente_hasta IS NULL OR (a.inicio AT TIME ZONE f.zona_horaria)::date <= res.vigente_hasta)
      FOR SHARE OF gf;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Frecuencia no autorizada para el grupo del bus' USING ERRCODE='23514';
  END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS viajes_grupo_frecuencia_autorizada ON rutaec.viajes;
CREATE TRIGGER viajes_grupo_frecuencia_autorizada BEFORE INSERT OR UPDATE ON rutaec.viajes
  FOR EACH ROW EXECUTE FUNCTION rutaec.verificar_grupo_frecuencia_viaje();
COMMIT;
