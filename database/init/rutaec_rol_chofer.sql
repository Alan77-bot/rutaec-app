-- Rol de chofer (CC-10 / CH-02). Aplicar también en bases existentes: el script es
-- idempotente y no borra datos. La relación chofer-viaje (CH-01) y el registro de
-- abordajes (CH-04) se agregan en sus propias migraciones.
BEGIN;

-- El chofer es personal de una cooperativa, igual que el gerente y el oficinista.
-- AYUDANTE se acepta para ser compatible con CH-03 (CDCA-30, rutaec_personal_bus.sql), que
-- redefine estas mismas restricciones: así ambos scripts sirven en cualquier orden. Esta
-- entrega solo crea cuentas de chofer.
ALTER TABLE rutaec.roles DROP CONSTRAINT IF EXISTS roles_codigo_check;
ALTER TABLE rutaec.roles ADD CONSTRAINT roles_codigo_check
  CHECK (codigo IN ('ADMINISTRADOR', 'GERENTE', 'OFICINISTA', 'CLIENTE', 'CHOFER', 'AYUDANTE'));

ALTER TABLE rutaec.miembros_cooperativa DROP CONSTRAINT IF EXISTS miembros_cooperativa_rol_check;
ALTER TABLE rutaec.miembros_cooperativa ADD CONSTRAINT miembros_cooperativa_rol_check
  CHECK (rol IN ('GERENTE', 'OFICINISTA', 'CHOFER', 'AYUDANTE'));

-- El catálogo de roles quedaba vacío en una base nueva y las asignaciones de personal
-- fallaban por la llave foránea; se completa sin tocar filas existentes.
INSERT INTO rutaec.roles (codigo, nombre) VALUES
  ('ADMINISTRADOR', 'Administrador'),
  ('GERENTE', 'Gerente de cooperativa'),
  ('OFICINISTA', 'Oficinista'),
  ('CLIENTE', 'Cliente'),
  ('CHOFER', 'Chofer')
ON CONFLICT (codigo) DO NOTHING;

COMMIT;
