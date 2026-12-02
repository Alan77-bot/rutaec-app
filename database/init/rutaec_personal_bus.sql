-- CDCA-30 / CH-03. Independiente de categorías y planos. Aplicar después del esquema general.
BEGIN;
-- Contrato CH-03: los integrantes 1 y 2 consumen estas asociaciones; no otorgan permisos de viaje.
ALTER TABLE rutaec.roles DROP CONSTRAINT IF EXISTS roles_codigo_check;
ALTER TABLE rutaec.roles ADD CONSTRAINT roles_codigo_check CHECK(codigo IN ('ADMINISTRADOR','GERENTE','OFICINISTA','CLIENTE','CHOFER','AYUDANTE'));
INSERT INTO rutaec.roles(codigo,nombre) VALUES('CHOFER','Chofer'),('AYUDANTE','Ayudante') ON CONFLICT DO NOTHING;
ALTER TABLE rutaec.miembros_cooperativa DROP CONSTRAINT IF EXISTS miembros_cooperativa_rol_check;
ALTER TABLE rutaec.miembros_cooperativa ADD CONSTRAINT miembros_cooperativa_rol_check CHECK(rol IN ('GERENTE','OFICINISTA','CHOFER','AYUDANTE'));
CREATE TABLE IF NOT EXISTS rutaec.personal_bus_asignaciones (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 cooperativa_id uuid NOT NULL,
 bus_id uuid NOT NULL,
 usuario_id uuid NOT NULL,
 puesto text NOT NULL CHECK(puesto IN ('CHOFER','AYUDANTE')),
 asignado_por uuid NOT NULL REFERENCES rutaec.usuarios(id),
 asignado_en timestamptz NOT NULL DEFAULT clock_timestamp(),
 retirado_en timestamptz,
 retirado_por uuid REFERENCES rutaec.usuarios(id),
 FOREIGN KEY(bus_id,cooperativa_id) REFERENCES rutaec.buses(id,cooperativa_id),
 FOREIGN KEY(cooperativa_id,usuario_id) REFERENCES rutaec.miembros_cooperativa(cooperativa_id,usuario_id),
 CHECK(retirado_en IS NULL OR retirado_en>=asignado_en)
);
CREATE UNIQUE INDEX IF NOT EXISTS personal_bus_unidad_activa ON rutaec.personal_bus_asignaciones(usuario_id) WHERE retirado_en IS NULL;
CREATE INDEX IF NOT EXISTS personal_bus_consulta ON rutaec.personal_bus_asignaciones(cooperativa_id,bus_id,asignado_en DESC);

COMMIT;
