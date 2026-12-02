-- Compara contenido de las tablas críticas y estructura; no imprime filas privadas.
SELECT json_build_object(
  'usuarios', (SELECT encode(sha256(convert_to(COALESCE(jsonb_agg(to_jsonb(t) ORDER BY to_jsonb(t)::text)::text,'[]'),'UTF8')),'hex') FROM rutaec.usuarios t),
  'viajes', (SELECT encode(sha256(convert_to(COALESCE(jsonb_agg(to_jsonb(t) ORDER BY to_jsonb(t)::text)::text,'[]'),'UTF8')),'hex') FROM rutaec.viajes t),
  'compras', (SELECT encode(sha256(convert_to(COALESCE(jsonb_agg(to_jsonb(t) ORDER BY to_jsonb(t)::text)::text,'[]'),'UTF8')),'hex') FROM rutaec.compras t),
  'pagos', (SELECT encode(sha256(convert_to(COALESCE(jsonb_agg(to_jsonb(t) ORDER BY to_jsonb(t)::text)::text,'[]'),'UTF8')),'hex') FROM rutaec.pagos t),
  'boletos', (SELECT encode(sha256(convert_to(COALESCE(jsonb_agg(to_jsonb(t) ORDER BY to_jsonb(t)::text)::text,'[]'),'UTF8')),'hex') FROM rutaec.boletos t),
  'detalles', (SELECT encode(sha256(convert_to(COALESCE(jsonb_agg(to_jsonb(t) ORDER BY to_jsonb(t)::text)::text,'[]'),'UTF8')),'hex') FROM rutaec.detalle_compra t),
  'tarifas', (SELECT encode(sha256(convert_to(COALESCE(jsonb_agg(to_jsonb(t) ORDER BY to_jsonb(t)::text)::text,'[]'),'UTF8')),'hex') FROM rutaec.tarifas_viaje t),
  'asientos', (SELECT encode(sha256(convert_to(COALESCE(jsonb_agg(to_jsonb(t) ORDER BY to_jsonb(t)::text)::text,'[]'),'UTF8')),'hex') FROM rutaec.asientos_viaje t),
  'estructura', (SELECT encode(sha256(convert_to(jsonb_agg(to_jsonb(c) ORDER BY c.table_name,c.ordinal_position)::text,'UTF8')),'hex') FROM (SELECT table_name,ordinal_position,column_name,column_default,is_nullable,data_type,udt_name FROM information_schema.columns WHERE table_schema='rutaec') c)
)::text;
