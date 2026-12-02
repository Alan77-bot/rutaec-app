# Escáner y abordaje (CC-19 / CH-04 · CDCA-52 · #91)

Responsable: integrante 4. Estado: implementado en la rama del cambio; pendiente de revisión de PR y de pruebas en base QA.

## CC-19 / CH-04 · Escáner y abordaje

Pantalla `/abordaje` (oficinista, gerente y administrador; el chofer se añade cuando exista su rol).

| Endpoint | Uso |
|---|---|
| `GET /api/boletos/abordaje/viajes` | Viajes publicados de la cooperativa de la sesión, desde 3 h antes de la salida hasta la llegada, con boletos abordados/emitidos. |
| `POST /api/boletos/verificar` | Consulta sin registrar (existente). |
| `POST /api/boletos/abordar` `{ codigo, viajeId }` | Verifica y confirma el abordaje. |

Reglas:

- `viajeId` es obligatorio al abordar. El boleto debe pertenecer a ese viaje.
- `codigo` puede ser el contenido del QR (`RUTAEC:<token>`) o, como alternativa si la cámara
  no está disponible, los 8 caracteres impresos en el boleto; este último solo se acepta dentro
  del viaje elegido y si identifica un único boleto.
- Resultados: `VALIDO` (con `abordado: true`), `ANULADO`, `YA_ABORDADO`, `VIAJE_INCORRECTO`,
  `VIAJE_CANCELADO`, `FUERA_DE_HORARIO`, `NO_ENCONTRADO` (también para boletos de otra cooperativa).
- El abordaje se guarda en `rutaec.eventos_salida` (tipo `BOLETO_ABORDADO`, clave
  `abordaje:<boleto_id>`, con `actor` en `datos` y la fecha en `creado_en`). La clave es única:
  con dos escaneos simultáneos solo uno inserta; el otro recibe `YA_ABORDADO`. No requiere migración.
- La pantalla distingue un error de conexión (el abordaje no se registró, se pide repetir)
  de un boleto inválido.
- Cámara: se usa `getUserMedia` con lectura por `jsQR`. En celular necesita HTTPS; si se deniega
  el permiso, la pantalla lo explica y deja el código manual.

### Pendiente de otros integrantes (contrato)

- **Chofer/ayudante (CH-01 a CH-03)**: hoy `puedeVerificar` y `viajesParaAbordar` solo aceptan
  personal de la cooperativa. Cuando existan el rol y la asignación efectiva personal-viaje,
  se debe restringir al personal asignado a ese viaje y agregar su ruta en `Protegida`/navegación.
  No se habilita a todos los choferes de una cooperativa.
- Prueba de celular con HTTPS y cámara real: no se pudo ejecutar en este entorno.

## Pruebas

La confirmación coordina en una transacción los bloqueos viaje → compra → boleto, compatibles con cancelación de viaje y anulación por devolución. Después de esperar se vuelve a leer y validar el boleto, y se inserta el evento dentro de la misma transacción. La clave única sigue protegiendo los reintentos. El reloj opcional del servicio se usa solo en pruebas con viajes futuros; el endpoint no acepta un reloj del navegador.

operaciones.integration.test.ts incluye PostgreSQL real: doble escaneo, cooperativa ajena, fuera de horario, y anulaciones/cancelaciones confirmadas mientras el abordaje espera el bloqueo. No modifica las fechas de snapshots publicados para simular el tiempo.

- Backend: `npm test` en `backend/` (incluye código corto del boleto).
- Frontend: `node --test tests/*.test.mjs` en `frontend/`.
- Ejecutado en PostgreSQL QA: doble escaneo, cooperativa ajena, fuera de horario y anulación/cancelación concurrentes. La suite backend pasó 216 pruebas, sin fallos ni omisiones, al revisar esta corrección.
- Quedan la comprobación HTTP del viaje incorrecto y la prueba con celular, HTTPS y cámara real. El reloj controlado de la prueba de servicio no sustituye estas verificaciones del dispositivo.
