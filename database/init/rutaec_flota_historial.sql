-- Aplicar después de rutaec_categorias_asiento.sql y rutaec_planos_bus.sql. No reescribe boletos ni compras.
BEGIN;
ALTER TABLE rutaec.categorias_asiento ADD COLUMN IF NOT EXISTS condiciones text NOT NULL DEFAULT '';
ALTER TABLE rutaec.categorias_asiento DROP CONSTRAINT IF EXISTS categorias_condiciones_longitud;
ALTER TABLE rutaec.categorias_asiento ADD CONSTRAINT categorias_condiciones_longitud CHECK(length(condiciones)<=2000);
ALTER TABLE rutaec.asientos_viaje ADD COLUMN IF NOT EXISTS categoria_nombre text;
ALTER TABLE rutaec.asientos_viaje ADD COLUMN IF NOT EXISTS categoria_color text;
ALTER TABLE rutaec.asientos_viaje ADD COLUMN IF NOT EXISTS categoria_condiciones text;
ALTER TABLE rutaec.asientos_viaje ADD COLUMN IF NOT EXISTS categoria_version integer;

CREATE TABLE IF NOT EXISTS rutaec.planos_viaje (
 viaje_id uuid PRIMARY KEY REFERENCES rutaec.viajes(id),
 cooperativa_id uuid NOT NULL REFERENCES rutaec.cooperativas(id),
 configuraciones jsonb NOT NULL CHECK(jsonb_typeof(configuraciones)='array'),
 categorias jsonb NOT NULL CHECK(jsonb_typeof(categorias)='array'),
 version_plano_bus integer,
 origen text NOT NULL CHECK(origen IN ('PLANO_BUS','ASIENTOS_HISTORICOS')),
 creado_en timestamptz NOT NULL DEFAULT clock_timestamp()
);

-- Las columnas anteriores quedan NULL en asientos antiguos. No actualizar
-- snapshots publicados ni inventar historia a partir del catálogo mutable.

CREATE OR REPLACE FUNCTION rutaec.fijar_categoria_asiento_viaje() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE cat record;
BEGIN
 SELECT c.nombre,c.color,c.condiciones,c.version INTO cat
 FROM rutaec.categorias_asiento c JOIN rutaec.viajes v ON v.cooperativa_id=c.cooperativa_id
 WHERE v.id=NEW.viaje_id AND c.codigo=NEW.categoria FOR SHARE OF c;
 IF NOT FOUND THEN RAISE EXCEPTION 'La categoría no pertenece a la cooperativa del viaje' USING ERRCODE='23514'; END IF;
 NEW.categoria_nombre:=cat.nombre; NEW.categoria_color:=cat.color;
 NEW.categoria_condiciones:=cat.condiciones; NEW.categoria_version:=cat.version;
 RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS flota_categoria_congelada ON rutaec.asientos_viaje;
CREATE TRIGGER flota_categoria_congelada BEFORE INSERT ON rutaec.asientos_viaje
 FOR EACH ROW EXECUTE FUNCTION rutaec.fijar_categoria_asiento_viaje();

-- Recuperación conservadora para viajes antiguos: únicamente geometría de sus
-- propios asientos, sin copiar baños/escaleras de la plantilla actual del bus.
CREATE OR REPLACE FUNCTION rutaec.inferir_plano_historico(p_viaje uuid) RETURNS jsonb LANGUAGE sql STABLE AS $$
 SELECT COALESCE(jsonb_agg(jsonb_build_object('piso',piso,'filas',filas,'columnas',columnas,'pasillo',pasillo,'espacios','[]'::jsonb,'asientoAyudante',false) ORDER BY piso),'[]'::jsonb)
 FROM (SELECT piso,MAX(fila) AS filas,MAX(columna) AS columnas,
   CASE WHEN MAX(columna)>=5 AND NOT bool_or(columna=3) THEN 3 ELSE 0 END AS pasillo
   FROM rutaec.asientos_viaje WHERE viaje_id=p_viaje GROUP BY piso) pisos;
$$;
CREATE OR REPLACE FUNCTION rutaec.categorias_historicas_viaje(p_viaje uuid) RETURNS jsonb LANGUAGE sql STABLE AS $$
 SELECT COALESCE(jsonb_agg(to_jsonb(c) ORDER BY c.codigo),'[]'::jsonb) FROM (
  SELECT DISTINCT ON (categoria) categoria AS codigo,COALESCE(categoria_nombre,categoria) AS nombre,
    COALESCE(categoria_color,CASE categoria WHEN 'VIP' THEN '#8a5500' ELSE '#1d3f68' END) AS color,categoria_condiciones AS condiciones,categoria_version AS version
  FROM rutaec.asientos_viaje WHERE viaje_id=p_viaje ORDER BY categoria,id
 ) c;
$$;

INSERT INTO rutaec.planos_viaje(viaje_id,cooperativa_id,configuraciones,categorias,origen)
 SELECT v.id,v.cooperativa_id,rutaec.inferir_plano_historico(v.id),rutaec.categorias_historicas_viaje(v.id),'ASIENTOS_HISTORICOS'
 FROM rutaec.viajes v WHERE v.estado<>'BORRADOR' AND EXISTS(SELECT 1 FROM rutaec.asientos_viaje s WHERE s.viaje_id=v.id)
 ON CONFLICT(viaje_id) DO NOTHING;

CREATE OR REPLACE FUNCTION rutaec.congelar_plano_publicado() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE plano record; asientos_bus jsonb; asientos_copia jsonb; configuracion jsonb; fuente text;
BEGIN
 IF NEW.estado<>'PUBLICADO' OR EXISTS(SELECT 1 FROM rutaec.planos_viaje WHERE viaje_id=NEW.id) THEN RETURN NEW; END IF;
 PERFORM 1 FROM rutaec.buses WHERE id=NEW.bus_id FOR SHARE;
 SELECT p.configuraciones,p.version INTO plano FROM rutaec.planos_bus p WHERE p.bus_id=NEW.bus_id;
 IF FOUND THEN
  SELECT jsonb_agg(jsonb_build_array(numero,piso,fila,columna,categoria,accesible,preferencial) ORDER BY piso,fila,columna)
   INTO asientos_bus FROM rutaec.asientos_bus WHERE bus_id=NEW.bus_id AND activo;
  SELECT jsonb_agg(jsonb_build_array(numero,piso,fila,columna,categoria,accesible,preferencial) ORDER BY piso,fila,columna)
   INTO asientos_copia FROM rutaec.asientos_viaje WHERE viaje_id=NEW.id;
  IF asientos_bus IS DISTINCT FROM asientos_copia THEN
   RAISE EXCEPTION 'La distribución del bus cambió durante la programación; vuelve a preparar el viaje' USING ERRCODE='23514';
  END IF;
  configuracion:=plano.configuraciones; fuente:='PLANO_BUS';
 ELSE
  configuracion:=rutaec.inferir_plano_historico(NEW.id); fuente:='ASIENTOS_HISTORICOS';
 END IF;
 INSERT INTO rutaec.planos_viaje(viaje_id,cooperativa_id,configuraciones,categorias,version_plano_bus,origen)
 VALUES(NEW.id,NEW.cooperativa_id,configuracion,rutaec.categorias_historicas_viaje(NEW.id),plano.version,fuente)
 ON CONFLICT(viaje_id) DO NOTHING;
 RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS flota_plano_publicado ON rutaec.viajes;
CREATE TRIGGER flota_plano_publicado AFTER INSERT OR UPDATE OF estado ON rutaec.viajes
 FOR EACH ROW EXECUTE FUNCTION rutaec.congelar_plano_publicado();

-- El boleto utiliza asiento_snapshot; enriquecer la compra desde la copia del
-- viaje y no desde el catálogo mutable. Los detalles anteriores quedan intactos.
CREATE OR REPLACE FUNCTION rutaec.congelar_categoria_detalle() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE s record;
BEGIN
 SELECT categoria_nombre,categoria_color,categoria_condiciones,categoria_version INTO s
 FROM rutaec.asientos_viaje WHERE viaje_id=NEW.viaje_id AND id=NEW.asiento_id;
 IF FOUND THEN NEW.asiento_snapshot:=COALESCE(NEW.asiento_snapshot,'{}'::jsonb)||jsonb_build_object(
  'categoria_nombre',s.categoria_nombre,'categoria_color',s.categoria_color,
  'categoria_condiciones',s.categoria_condiciones,'categoria_version',s.categoria_version); END IF;
 RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS zz_flota_categoria_detalle ON rutaec.detalle_compra;
CREATE TRIGGER zz_flota_categoria_detalle BEFORE INSERT ON rutaec.detalle_compra
 FOR EACH ROW EXECUTE FUNCTION rutaec.congelar_categoria_detalle();
COMMIT;
