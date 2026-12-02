-- CDCA-32. Independiente de publicidad y flota. Aplicar sobre esquema general.
BEGIN;
CREATE TABLE IF NOT EXISTS rutaec.valoraciones_viaje (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 boleto_id uuid NOT NULL UNIQUE REFERENCES rutaec.boletos(id),
 usuario_id uuid NOT NULL REFERENCES rutaec.usuarios(id),
 cooperativa_id uuid NOT NULL REFERENCES rutaec.cooperativas(id),
 viaje_id uuid NOT NULL REFERENCES rutaec.viajes(id),
 puntuacion integer NOT NULL CHECK(puntuacion BETWEEN 1 AND 5),
 comentario text NOT NULL DEFAULT '' CHECK(length(comentario)<=1000),
 oculta boolean NOT NULL DEFAULT false,
 motivo_moderacion text,
 moderado_por uuid REFERENCES rutaec.usuarios(id),
 moderado_en timestamptz,
 version integer NOT NULL DEFAULT 1,
 creada_en timestamptz NOT NULL DEFAULT clock_timestamp(),
 actualizada_en timestamptz NOT NULL DEFAULT clock_timestamp()
);
CREATE INDEX IF NOT EXISTS valoraciones_cooperativa_idx ON rutaec.valoraciones_viaje(cooperativa_id,creada_en DESC);
CREATE TABLE IF NOT EXISTS rutaec.valoraciones_historial (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), valoracion_id uuid NOT NULL REFERENCES rutaec.valoraciones_viaje(id),
 actor_id uuid NOT NULL REFERENCES rutaec.usuarios(id), anterior jsonb, nuevo jsonb NOT NULL,
 creado_en timestamptz NOT NULL DEFAULT clock_timestamp()
);
CREATE OR REPLACE FUNCTION rutaec.validar_valoracion_viaje() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE compra record;
BEGIN
 IF TG_OP='UPDATE' AND (NEW.boleto_id,NEW.usuario_id,NEW.cooperativa_id,NEW.viaje_id) IS DISTINCT FROM (OLD.boleto_id,OLD.usuario_id,OLD.cooperativa_id,OLD.viaje_id) THEN
  RAISE EXCEPTION 'No trasladar valoraciones entre compradores, boletos o viajes'; END IF;
 IF TG_OP='UPDATE' AND NEW.puntuacion=OLD.puntuacion AND NEW.comentario=OLD.comentario THEN RETURN NEW; END IF;
 SELECT c.comprador_id,c.cooperativa_id,c.viaje_id,b.estado AS boleto_estado,c.estado AS compra_estado,d.estado AS detalle_estado,v.estado AS viaje_estado,a.fin
 INTO compra FROM rutaec.boletos b JOIN rutaec.compras c ON c.id=b.compra_id
 JOIN rutaec.detalle_compra d ON d.id=b.detalle_id JOIN rutaec.viajes v ON v.id=c.viaje_id
 JOIN rutaec.agenda_bus a ON a.id=v.agenda_id WHERE b.id=NEW.boleto_id FOR SHARE OF b,c,d,v,a;
 IF NOT FOUND OR compra.comprador_id<>NEW.usuario_id OR compra.boleto_estado<>'EMITIDO' OR compra.compra_estado<>'CONFIRMADA'
 OR compra.detalle_estado<>'CONFIRMADO' OR compra.viaje_estado='CANCELADO' OR compra.fin>clock_timestamp() THEN
  RAISE EXCEPTION 'Solo se valoran viajes realizados con un boleto válido del comprador' USING ERRCODE='23514'; END IF;
 NEW.cooperativa_id:=compra.cooperativa_id; NEW.viaje_id:=compra.viaje_id;
 RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS validar_valoracion_viaje ON rutaec.valoraciones_viaje;
CREATE TRIGGER validar_valoracion_viaje BEFORE INSERT OR UPDATE ON rutaec.valoraciones_viaje FOR EACH ROW EXECUTE FUNCTION rutaec.validar_valoracion_viaje();
CREATE OR REPLACE FUNCTION rutaec.historial_valoracion_viaje() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE actor uuid;
BEGIN
 actor:=NULLIF(current_setting('app.usuario_id',true),'')::uuid;
 INSERT INTO rutaec.valoraciones_historial(valoracion_id,actor_id,anterior,nuevo)
 VALUES(NEW.id,COALESCE(actor,NEW.usuario_id),CASE WHEN TG_OP='UPDATE' THEN to_jsonb(OLD) ELSE NULL END,to_jsonb(NEW));
 RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS historial_valoracion_viaje ON rutaec.valoraciones_viaje;
CREATE TRIGGER historial_valoracion_viaje AFTER INSERT OR UPDATE ON rutaec.valoraciones_viaje FOR EACH ROW EXECUTE FUNCTION rutaec.historial_valoracion_viaje();
CREATE OR REPLACE VIEW rutaec.v_valoraciones_publicas AS
 SELECT x.id,x.cooperativa_id,x.viaje_id,x.puntuacion,x.comentario,x.creada_en
 FROM rutaec.valoraciones_viaje x JOIN rutaec.boletos b ON b.id=x.boleto_id
 JOIN rutaec.compras c ON c.id=b.compra_id JOIN rutaec.detalle_compra d ON d.id=b.detalle_id
 JOIN rutaec.viajes v ON v.id=x.viaje_id JOIN rutaec.agenda_bus a ON a.id=v.agenda_id
 JOIN rutaec.cooperativas co ON co.id=x.cooperativa_id
 WHERE NOT x.oculta AND co.activa AND b.estado='EMITIDO' AND c.estado='CONFIRMADA'
 AND d.estado='CONFIRMADO' AND v.estado<>'CANCELADO' AND a.fin<=clock_timestamp();
COMMIT;
