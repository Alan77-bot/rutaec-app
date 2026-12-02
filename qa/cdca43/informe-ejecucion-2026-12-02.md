# CDCA-43 / AD-E01: simulación y recuperación en QA

El 02/12/2026 se comprobó la recuperación del backend de RutaEC en el proyecto Docker aislado `rutaec-cdca43-qa`. El servicio volvió a responder con la imagen original y conservó los datos críticos y el resultado de los flujos probados.

- Solicitud [CDCA-43](https://yostinpenaloza18052.atlassian.net/browse/CDCA-43), [issue #122](https://github.com/Alan77-bot/rutaec-app/issues/122) y [PR #133](https://github.com/Alan77-bot/rutaec-app/pull/133).
- Darío Joel autorizó el ejercicio QA en el [comentario 10097](https://yostinpenaloza18052.atlassian.net/browse/CDCA-43?focusedCommentId=10097) a las 17:01:16 (UTC−5), con referencia a la aprobación 21. Jostin Peñaloza es el implementador. La decisión de QA sobre los resultados sigue pendiente.
- Código del procedimiento al ejecutar `dcf1ccb4362aafb31801c2add7f2ac6a6e73960e`. Imagen de aplicación del commit `4229e8837ac161960dbeb625b0c73a9f4ad55e91`, ID `sha256:3c1a66a4b546cd341b17de868f5adcbb15e79bb45211767497f96550bd8a524d`.
- Antes de simular se verificaron las etiquetas de los tres contenedores, la red interna, la imagen activa original, la salud de las dos bases y la coincidencia de huellas con la restauración comprobada. La imagen usa Node 24.23.0 y PostgreSQL 17.11. Los datos y el pago de demostración son sintéticos. Véase el [informe de preparación](informe-preparacion-2026-12-02.md).

| Hora de Ecuador y Colombia continental | Resultado observado |
| --- | --- |
| 17:04:51.077 | Inicio de la recreación del backend con el comando temporal que termina con código 43. |
| 17:05:12.935 | Salida 43 confirmada y evidencia registrada. |
| 17:06:12.219 | Backend recreado con la imagen fijada. Salud HTTP 200, PostgreSQL y consulta Prisma correctas. Coinciden los conteos, las huellas de ocho tablas críticas y la estructura verificada. |
| 17:06:38.455 | Validación posterior correcta de sesión, consulta del viaje y comprobación de la reserva existente. El reintento idempotente del pago de demostración conservó el único pago y boleto. El PDF siguió disponible y tuvo 8.795 bytes. |

El intervalo entre inicio de la recreación fallida y final de las comprobaciones de recuperación fue de **81,14 s**. Es el límite superior de indisponibilidad porque incluye comprobaciones. La validación funcional posterior quedó registrada 107,38 s después del inicio. El backend terminó en estado `running` con el ID de imagen indicado arriba. La base origen conservó **2 usuarios, 14 viajes, 1 compra, 1 pago y 1 boleto**. La restauración se comprobó previamente en la base secundaria y la recuperación del backend utilizó la base QA origen intacta.

## Hallazgos y revisión

- El arranque nuevo tardó en aceptar las primeras solicitudes. Los reintentos de salud permitieron esperar a que el servicio estuviera disponible antes de comprobar datos y flujos.
- El informe crudo de recuperación calculó una duración negativa por una doble conversión de la fecha UTC en PowerShell. Se conservó la evidencia original y se restaron las fechas ISO registradas directamente: `2026-12-02T22:06:12.2191528Z` menos `2026-12-02T22:04:51.0774411Z`. Se corrigió el cálculo y se validó sobre las mismas marcas tanto con entrada `DateTime` como con texto ISO. Ambas dieron **81,1417117 s**. No se repitió la caída.
- La evidencia cruda queda en la carpeta local excluida `.qa-cdca43/ejecucion-2026-12-02/`, en `eventos.jsonl`, `fallo-observado.json`, `recuperacion.json` y `flujos-despues.json`. El respaldo original conserva su SHA-256 `FF9750E70D47633F9E9A5DD86F5D3652FA957EF01B82B3DDCF8DEE6D8B959F09`.
- La revisión independiente debe contrastar estos resultados con los criterios ACS. El ensayo comprueba un fallo sintético de arranque, la recuperación del servicio, los flujos indicados y la conservación de los datos verificados en QA.
