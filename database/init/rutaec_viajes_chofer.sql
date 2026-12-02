-- CDCA-41 / CH-01. Aplicar después de rutaec_personal_bus.sql y rutaec_rol_chofer.sql.
BEGIN;
CREATE TABLE IF NOT EXISTS rutaec.viajes_chofer_asignaciones (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  cooperativa_id uuid NOT NULL,
  viaje_id uuid NOT NULL,
  usuario_id uuid NOT NULL REFERENCES rutaec.usuarios(id),
  personal_bus_id uuid NOT NULL REFERENCES rutaec.personal_bus_asignaciones(id),
  asignado_por uuid NOT NULL REFERENCES rutaec.usuarios(id),
  asignado_en timestamptz NOT NULL DEFAULT clock_timestamp(),
  vence_en timestamptz NOT NULL,
  retirado_en timestamptz,
  retirado_por uuid REFERENCES rutaec.usuarios(id),
  FOREIGN KEY (viaje_id,cooperativa_id) REFERENCES rutaec.viajes(id,cooperativa_id),
  FOREIGN KEY (cooperativa_id,usuario_id) REFERENCES rutaec.miembros_cooperativa(cooperativa_id,usuario_id),
  CHECK (vence_en > asignado_en),
  CHECK ((retirado_en IS NULL) = (retirado_por IS NULL)),
  CHECK (retirado_en IS NULL OR retirado_en >= asignado_en)
);
CREATE UNIQUE INDEX IF NOT EXISTS viajes_un_chofer_activo
  ON rutaec.viajes_chofer_asignaciones(viaje_id) WHERE retirado_en IS NULL;
CREATE INDEX IF NOT EXISTS viajes_chofer_usuario
  ON rutaec.viajes_chofer_asignaciones(cooperativa_id,usuario_id,vence_en);

-- Una asociación general nunca autoriza por sí sola. Se exige la relación efectiva
-- y se comprueban de nuevo usuario, membresía, unidad y vigencia en cada lectura.
CREATE OR REPLACE VIEW rutaec.viajes_chofer_autorizados AS
SELECT a.id AS asignacion_id,a.usuario_id,a.cooperativa_id,v.id AS viaje_id,
       v.bus_id,v.frecuencia_id,v.ruta_id,v.estado,g.inicio,g.fin
FROM rutaec.viajes_chofer_asignaciones a
JOIN rutaec.viajes v ON v.id=a.viaje_id AND v.cooperativa_id=a.cooperativa_id
JOIN rutaec.agenda_bus g ON g.id=v.agenda_id AND g.bus_id=v.bus_id
JOIN rutaec.personal_bus_asignaciones p ON p.id=a.personal_bus_id
  AND p.usuario_id=a.usuario_id AND p.cooperativa_id=a.cooperativa_id
  AND p.bus_id=v.bus_id AND p.puesto='CHOFER' AND p.retirado_en IS NULL
JOIN rutaec.usuarios u ON u.id=a.usuario_id AND u.activo AND u.correo_verificado_en IS NOT NULL
JOIN rutaec.miembros_cooperativa m ON m.usuario_id=a.usuario_id
  AND m.cooperativa_id=a.cooperativa_id AND m.activo AND m.rol='CHOFER'
WHERE a.retirado_en IS NULL AND a.asignado_en<=clock_timestamp()
  AND a.vence_en>clock_timestamp() AND g.fin>clock_timestamp()
  AND v.estado IN ('PUBLICADO','CERRADO');
COMMIT;
