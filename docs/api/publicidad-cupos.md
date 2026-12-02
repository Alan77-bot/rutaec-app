# PUB-03 — Cupos de publicidad del administrador

Solicitud autorizada: [CDCA-31](https://yostinpenaloza18052.atlassian.net/servicedesk/customer/portal/2/CDCA-31). Issue: [#75](https://github.com/Alan77-bot/rutaec-app/issues/75). Migración independiente: `database/init/rutaec_publicidad.sql`, después de `rutaec_schema.sql`; no requiere complementos de flota ni valoraciones. La conexión de selección del gerente (PUB-01), portada (PUB-02) y API pública (PUB-04) pertenece a los otros integrantes; no se presenta esta entrega como publicidad completa.

## Reglas confirmadas por el usuario

- El administrador indica fechas explícitas de inicio y fin, inclusivas, evaluadas en `America/Guayaquil`. La interfaz propone fechas editables; no renueva ni cobra automáticamente.
- LIMITADA habilita una cantidad de frecuencias; cupo cero significa ninguna. El gerente no puede modificar el permiso.
- TODAS incluye automáticamente las frecuencias nuevas y activas de esa cooperativa. No necesita selecciones manuales ni equivale a un número grande inventado.
- Si se reduce una cantidad o se pasa de TODAS a LIMITADA con más selecciones manuales que el cupo nuevo, se rechaza el guardado. El gerente debe retirar las sobrantes primero. Se cuentan todas las selecciones almacenadas, incluidas las de frecuencias desactivadas hasta que se retiren.
- Una cooperativa/frecuencia inactiva o un permiso deshabilitado/fuera de vigencia no aparece en la vista efectiva. Deshabilitar o vencer no borra historial ni selecciones.
- El pago se gestiona fuera de RutaEC. Aquí no hay cobro, comprobante publicitario, pasarela ni solicitud de pago.

## Interfaz

Administrador → Cooperativas → botón **Publicidad** de la cooperativa. Permite habilitar, limitar, indicar vigencia o conceder TODAS. Muestra selecciones manuales, frecuencias publicitadas actualmente y los últimos veinte cambios. Utiliza versiones para rechazar sobrescrituras desde otra ventana.

## API autenticada

| Ruta | Permiso | Resultado |
|---|---|---|
| `GET /api/publicidad/cooperativas/:id/cupo` | Administrador o gerente de esa cooperativa | Estado del permiso y contadores |
| `PUT /api/publicidad/cooperativas/:id/cupo` | Administrador | Guarda y devuelve el estado actualizado |
| `GET /api/publicidad/cooperativas/:id/historial` | Administrador | Últimos veinte cambios, anterior/nuevo y fecha |

Las escrituras requieren origen permitido y cookie de sesión. El ID de cooperativa del gerente se valida contra la sesión; no se acepta pertenencia declarada en el cuerpo.

```json
{
  "modalidad": "LIMITADA",
  "cupo": 5,
  "habilitada": true,
  "desde": "2026-12-01",
  "hasta": "2026-12-31",
  "version": 0
}
```

Versión cero solo para el primer guardado. Para editar se envía la versión recibida; 409 indica que debe recargarse o retirar selecciones antes de reducir. Para TODAS se envía `cupo: 0`. El límite técnico de LIMITADA es 10000, no una tarifa ni una obligación comercial.

Respuesta bajo `datos`: `{ cooperativa: {id,nombre_comercial,activa}, permiso: {modalidad,cupo,habilitada,desde,hasta,version,actualizado_en,vigente} | null, seleccionadas, publicitadas }`. La ausencia de fila equivale a no tener publicidad habilitada.

## Contrato para el líder y PUB-04

El selector del gerente se documenta en [publicidad-seleccion-gerente.md](publicidad-seleccion-gerente.md). Coordina un bloqueo externo compartido de cooperativa con el orden de administración y después toma el bloqueo exclusivo del permiso antes de modificar selecciones.

- `publicidad_cupos`: una fila por cooperativa; permiso con versión y auditoría.
- `publicidad_selecciones`: clave `(cooperativa_id,frecuencia_id)`, FK compuesta a la frecuencia propia, actor y fecha. Retirar y añadir dentro de una sola transacción para sustituir selecciones. Las filas no se trasladan por UPDATE.
- El trigger de inserción bloquea la fila del permiso, valida vigencia, pertenencia, actividad y cantidad. Esto mantiene el límite ante selecciones simultáneas. Puede retirarse una selección aunque haya vencido el permiso.
- En modalidad TODAS el trigger rechaza inserciones manuales porque todas las frecuencias activas ya están incluidas. Las selecciones previas se conservan para que no se pierda el historial al cambiar de modalidad.
- `v_publicidad_frecuencias` entrega `cooperativa_id, frecuencia_id, modalidad, desde, hasta`, solo para publicidad efectiva. Cada frecuencia aparece una vez y TODAS incluye nuevas filas automáticamente. PUB-04 puede unir la vista a recorridos y datos públicos sin copiar otra regla de cupos.
- PUB-01 debe manejar un doble clic de selección de forma idempotente, confirmar el estado actual y conservar la pertenencia de la sesión. Es obligatorio leer y bloquear el permiso antes de retirar/añadir su selección; el mensaje de límite no debe presentarse como un fallo genérico.

Esta entrega no crea la pantalla de selección del gerente ni el endpoint público de destacadas, para conservar el reparto aprobado. Los otros integrantes deben aplicar el mismo SQL y consumir este contrato.

## Cambio de modalidad y contrato de integración

Al pasar de LIMITADA a TODAS se conservan las selecciones manuales, pero la vista devuelve dinámicamente todas las frecuencias activas. Al volver a LIMITADA se usan exclusivamente las selecciones manuales conservadas: si no hay ninguna, no se destaca ninguna; si exceden el cupo nuevo se rechaza el guardado hasta retirar sobrantes. No se materializan ni eligen frecuencias arbitrariamente.

Todas las operaciones del selector (incluida retirada y sustitución) deben tomar primero `SELECT cooperativa_id FROM rutaec.publicidad_cupos WHERE cooperativa_id=$1 FOR UPDATE` dentro de su transacción. Después se retiran/añaden filas; el trigger de altas comprueba límite/actividad/vigencia y el de retirada también toma el bloqueo, sin impedir retiros con permiso vencido. Usar siempre este orden para evitar interbloqueos al sustituir. PUB-01 corresponde a CDCA-42 del líder; PUB-04 debe consumir `v_publicidad_frecuencias` o replicar exactamente sus filtros.

Instalación en una base existente, tras respaldo y aprobación del responsable: aplicar exclusivamente `database/init/rutaec_publicidad.sql` mediante psql con `ON_ERROR_STOP=1`, regenerar Prisma y reconstruir backend/frontend. Reiniciar Docker no reaplica inicializadores a volúmenes existentes. No borrar volúmenes.

Reversión: deshabilitar permisos conserva selecciones/auditoría. Si ya hay datos nuevos no eliminar tablas ni restaurar un respaldo antiguo sobre una base con compras recientes; volver a una versión compatible o tramitar corrección hacia adelante. No se aplicó esta migración sobre la base compartida desde esta rama.

## Verificación

Crear cupo, guardar/recargar, editar con versión obsoleta, fechas inválidas, cupo cero, reducción rechazada, vigencia y desactivación; seleccionar al límite y superar con dos solicitudes; validar dos cooperativas y frecuencia ajena; activar TODAS y crear otra frecuencia. El recorrido visual y la integración completa con PUB-01/PUB-04 siguen pendientes de QA del equipo.


### Comprobaciones realizadas en esta rama (01/12/2026)

- Prisma Client 7.10.0 generado y TypeScript del backend sin errores.
- Frontend compilado; Vite conserva su aviso de tamaño de chunk, sin impedir la compilación.
- `rutaec_schema.sql` y la migración exclusiva de publicidad aplicadas sobre una base nueva de PostgreSQL 17; reaplicación de publicidad sin errores.
- Ocho pruebas API/SQL pasaron en una base local aislada: permisos y origen, datos/versión/auditoría, dos selecciones simultáneas, frecuencia ajena/cupo cero, reducción concurrente, TODAS con frecuencia creada después y retorno a LIMITADA, retiro vencido y vigencia inclusiva independiente de la zona de sesión.

Para reproducir la suite, preparar una base LOCAL de prueba cuyo nombre termine en `_cdca31_pruebas`, aplicar los dos SQL anteriores, configurar DATABASE_URL hacia ella y RUTAEC_TEST_PUBLICIDAD=1, y ejecutar desde backend:

```text
node --import tsx --test src/modules/publicidad/publicidad.integration.test.ts
```

La suite crea y retira únicamente sus fixtures sintéticos; no usar una base compartida. No se han aplicado cambios en la base de otros integrantes ni se certifica su endpoint PUB-04.
