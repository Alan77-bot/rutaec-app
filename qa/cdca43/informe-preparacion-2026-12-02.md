# CDCA-43 / AD-E01: preparación y respaldo comprobados

Estado: **parcial**, 02/12/2026. Implementador/ejecutor: Jostin Peñaloza. QA independiente prevista: Dario Joel. Solicitud: https://yostinpenaloza18052.atlassian.net/browse/CDCA-43. Issue: https://github.com/Alan77-bot/rutaec-app/issues/122.

## Alcance y trazabilidad

La aprobación 21 de Jira registra la decisión favorable de Darío del 01/12/2026, 22:43:15 UTC-5, sobre la propuesta. La ventana concreta para inducir la caída no se ha confirmado en esta continuación; no se declara autorización de ejecución en su nombre. Solo se preparó y verificó la copia aislada.

Se incorporaron CDCA-41 y el `develop 2bbd4a8` que contiene los contratos de los demás integrantes, conservando ramas e historial. Merge local de CDCA-42: `e9dd9d7`; merge local de CDCA-43: `33e06f3`. Mejoras del validador/huellas: `a12036f`; procedimiento: `4229e88`; corrección del chequeo de red: `eb1bd72`. Sin cambios a main/develop, push ni PR.

Imagen de aplicación de referencia: commit `4229e8837ac161960dbeb625b0c73a9f4ad55e91`, ID `sha256:3c1a66a4b546cd341b17de868f5adcbb15e79bb45211767497f96550bd8a524d`. El ejecutor PowerShell incluye la corrección posterior `eb1bd72`; ese ajuste del host no reconstruyó ni sustituyó la imagen de aplicación.

## Entorno

Proyecto Docker `rutaec-cdca43-qa`, Node **24.23.0**, PostgreSQL **17.11**, red interna propia, volúmenes `pgdata`, `pgrestauracion` y `archivos` del proyecto. Base origen `rutaec_cdca43_qa`; secundaria `rutaec_cdca43_restauracion`. No se montó el `.env`, almacenamiento ni base de la aplicación habitual. Se cargaron dos cooperativas y viajes exclusivamente sintéticos, más un cliente QA prevalidado y sin identidad real.

La tarjeta de prueba no realiza cobros y SMTP está vacío. Las credenciales ficticias del script no corresponden a usuarios de la aplicación habitual. No se publican el dump ni los registros de compra completos: permanecen en `.qa-cdca43/` y el volumen QA, fuera de Git.

## Resultados observados

Horas de Colombia/Ecuador continental (UTC-5), convertidas de los eventos UTC:

| Comprobación | Resultado y evidencia |
|---|---|
| Parser, Compose y TypeScript | Correctos antes de construir; se comprobó también el script TS de QA, excluido del tsconfig principal |
| Arranque | Backend respondió HTTP 200 dentro de la red QA; conexión Prisma/SQL correcta |
| Flujos iniciales | Correctos a las 15:16:43; fase medida 27,92 s, incluyendo comprobaciones y llamadas Docker |
| Login y viaje | Sesión API real del cliente ficticio y viaje disponible Ambato–Quito |
| Reserva y pago | Reintentos con las mismas claves mantuvieron una compra, un pago demo y un boleto; no hubo cobro real |
| PDF | Descarga autenticada HTTP 200, tipo PDF y cabecera `%PDF-`; 8.795 bytes |
| Respaldo | Creado a las 15:17:20; fase 13,85 s; formato custom PostgreSQL, 299.043 bytes |
| Restauración secundaria | `pg_restore --exit-on-error --no-owner --no-acl` correcto, sin `--clean`; terminada a las 15:18:42, fase 22,35 s |
| Contenido y estructura | Iguales los conteos, SHA-256 de ocho tablas críticas y estructura de columnas |
| Compatibilidad Prisma | A las 15:19:56, la imagen leyó en la secundaria una compra, un pago y un boleto |

Conteos de origen y destino: **usuarios 2, viajes 14, compras 1, pagos 1, boletos 1**. Hash del dump: `FF9750E70D47633F9E9A5DD86F5D3652FA957EF01B82B3DDCF8DEE6D8B959F09`.

Evidencias locales: `inventario.json`, `eventos.jsonl`, `flujos-antes.json`, `respaldo.dump`, `respaldo.json`, `restauracion.json` y `compatibilidad-restaurada.json` dentro de `.qa-cdca43/`. Las huellas cubren usuarios, viajes, compras, pagos, boletos, detalle_compra, tarifas_viaje y asientos_viaje; no certifican adjuntos ni todos los objetos del esquema.

## Hallazgo y corrección durante preparación

El backend arrancó, pero el primer chequeo desde Windows al puerto 53043 fue rechazado mientras que el mismo HTTP dentro del contenedor respondió 200. El primer `Preparar` terminó con error de chequeo de salud; no se descartó esa observación ni se confundió con el fallo simulado del ensayo. Se cambió el chequeo para ejecutarlo en el propio contenedor, manteniendo `internal: true`. El inventario, imagen y datos preparados se conservaron, sin repetir Preparar ni borrar recursos.

Durante `npm ci` del build se mostró un resumen de auditoría de 11 avisos (3 moderados, 7 altos y 1 crítico). No se cambiaron dependencias ni se atribuyó explotación a esos avisos. Su análisis y eventual actualización requieren revisión específica; este ensayo no los corrige.

## Estado de los casos ACS y próximos pasos

| Caso | Estado actual |
|---|---|
| T1 | Base secundaria restaurada y compatible con Prisma; no se ha ensayado recuperación después de una caída |
| T2 | Salud HTTP/SQL inicial correcta; comprobación posterior a la recuperación pendiente |
| T3 | Flujo inicial completo e idempotente correcto; comparación posterior pendiente |
| T4 | Restauración con conteos, huellas y columnas coincidentes; conservación tras caída pendiente |
| T5 | Fases de preparación/respaldo/restauración medidas; todavía no existe medida de indisponibilidad o RTO |
| T6 | Hallazgo previo documentado; revisión posterior e independiente pendientes |

Antes de continuar: confirmar y registrar la ventana del ensayo. Después ejecutar SimularFallo con la referencia real, observar salida 43, Recuperar con la imagen fijada y VerificarFlujos. Completar una copia de la plantilla con resultados reales y revisión QA independiente. No cerrar CDCA-43 ni registrar éxito final por estas comprobaciones previas. Los recursos QA siguen disponibles y la aplicación habitual permanece separada.
