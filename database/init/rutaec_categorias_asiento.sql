-- Integrante 3. Complemento local, aditivo e idempotente. Aplicar después del esquema general.
BEGIN;
CREATE TABLE IF NOT EXISTS rutaec.categorias_asiento (
  cooperativa_id uuid NOT NULL REFERENCES rutaec.cooperativas(id),
  codigo text NOT NULL CHECK (codigo ~ '^[A-Z][A-Z0-9_]{0,29}$'),
  nombre text NOT NULL CHECK (length(trim(nombre)) BETWEEN 1 AND 60),
  color text NOT NULL DEFAULT '#1d3f68' CHECK (color ~ '^#[0-9a-fA-F]{6}$'),
  activa boolean NOT NULL DEFAULT true,
  version integer NOT NULL DEFAULT 1,
  PRIMARY KEY (cooperativa_id,codigo)
);
INSERT INTO rutaec.categorias_asiento(cooperativa_id,codigo,nombre,color)
SELECT c.id,v.codigo,v.nombre,v.color FROM rutaec.cooperativas c
CROSS JOIN (VALUES ('NORMAL','Normal','#1d3f68'),('VIP','VIP','#8a5500')) v(codigo,nombre,color)
ON CONFLICT DO NOTHING;
CREATE OR REPLACE FUNCTION rutaec.inicializar_categorias_flota() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 INSERT INTO rutaec.categorias_asiento(cooperativa_id,codigo,nombre,color)
 VALUES(NEW.id,'NORMAL','Normal','#1d3f68'),(NEW.id,'VIP','VIP','#8a5500') ON CONFLICT DO NOTHING;
 RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS categorias_iniciales_flota ON rutaec.cooperativas;
CREATE TRIGGER categorias_iniciales_flota AFTER INSERT ON rutaec.cooperativas FOR EACH ROW EXECUTE FUNCTION rutaec.inicializar_categorias_flota();
ALTER TABLE rutaec.asientos_bus DROP CONSTRAINT IF EXISTS asientos_bus_categoria_check;
ALTER TABLE rutaec.asientos_viaje DROP CONSTRAINT IF EXISTS asientos_viaje_categoria_check;
ALTER TABLE rutaec.tarifas_viaje DROP CONSTRAINT IF EXISTS tarifas_viaje_categoria_check;
ALTER TABLE rutaec.asientos_bus ADD CONSTRAINT asientos_bus_categoria_check CHECK(categoria ~ '^[A-Z][A-Z0-9_]{0,29}$');
ALTER TABLE rutaec.asientos_viaje ADD CONSTRAINT asientos_viaje_categoria_check CHECK(categoria ~ '^[A-Z][A-Z0-9_]{0,29}$');
ALTER TABLE rutaec.tarifas_viaje ADD CONSTRAINT tarifas_viaje_categoria_check CHECK(categoria ~ '^[A-Z][A-Z0-9_]{0,29}$');
CREATE OR REPLACE FUNCTION rutaec.validar_categoria_flota() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 PERFORM 1 FROM rutaec.categorias_asiento c JOIN rutaec.buses b ON b.cooperativa_id=c.cooperativa_id
 WHERE b.id=NEW.bus_id AND c.codigo=NEW.categoria AND c.activa FOR SHARE OF c;
 IF NOT FOUND THEN RAISE EXCEPTION 'Categoría inactiva o ajena a la cooperativa' USING ERRCODE='23514'; END IF;
 RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS categoria_valida_flota ON rutaec.asientos_bus;
CREATE TRIGGER categoria_valida_flota BEFORE INSERT OR UPDATE OF categoria,bus_id ON rutaec.asientos_bus FOR EACH ROW EXECUTE FUNCTION rutaec.validar_categoria_flota();
-- Los snapshots de viajes/tarifas NO referencian el catálogo mutable de la flota.
ALTER TABLE rutaec.categorias_asiento ADD COLUMN IF NOT EXISTS condiciones text NOT NULL DEFAULT '';
ALTER TABLE rutaec.categorias_asiento DROP CONSTRAINT IF EXISTS categorias_condiciones_longitud;
ALTER TABLE rutaec.categorias_asiento ADD CONSTRAINT categorias_condiciones_longitud CHECK(length(condiciones)<=2000);
ALTER TABLE rutaec.asientos_viaje ADD COLUMN IF NOT EXISTS categoria_nombre text;
ALTER TABLE rutaec.asientos_viaje ADD COLUMN IF NOT EXISTS categoria_color text;
ALTER TABLE rutaec.asientos_viaje ADD COLUMN IF NOT EXISTS categoria_condiciones text;
ALTER TABLE rutaec.asientos_viaje ADD COLUMN IF NOT EXISTS categoria_version integer;


INSERT INTO rutaec.categorias_asiento(cooperativa_id,codigo,nombre,color)
SELECT cooperativa_id,codigo,codigo,'#1d3f68' FROM (
 SELECT b.cooperativa_id,a.categoria AS codigo FROM rutaec.asientos_bus a JOIN rutaec.buses b ON b.id=a.bus_id
 UNION SELECT v.cooperativa_id,a.categoria FROM rutaec.asientos_viaje a JOIN rutaec.viajes v ON v.id=a.viaje_id
 UNION SELECT v.cooperativa_id,t.categoria FROM rutaec.tarifas_viaje t JOIN rutaec.viajes v ON v.id=t.viaje_id
) existentes ON CONFLICT DO NOTHING;
CREATE OR REPLACE FUNCTION rutaec.fijar_categoria_asiento_viaje() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE cat record;
BEGIN
 SELECT c.nombre,c.color,c.condiciones,c.version INTO cat
 FROM rutaec.categorias_asiento c JOIN rutaec.viajes v ON v.cooperativa_id=c.cooperativa_id
 WHERE v.id=NEW.viaje_id AND c.codigo=NEW.categoria AND c.activa FOR SHARE OF c;
 IF NOT FOUND THEN RAISE EXCEPTION 'La categoría está inactiva o no pertenece a la cooperativa del viaje' USING ERRCODE='23514'; END IF;
 NEW.categoria_nombre:=cat.nombre; NEW.categoria_color:=cat.color;
 NEW.categoria_condiciones:=cat.condiciones; NEW.categoria_version:=cat.version;
 RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS flota_categoria_congelada ON rutaec.asientos_viaje;
CREATE TRIGGER flota_categoria_congelada BEFORE INSERT ON rutaec.asientos_viaje
 FOR EACH ROW EXECUTE FUNCTION rutaec.fijar_categoria_asiento_viaje();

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
