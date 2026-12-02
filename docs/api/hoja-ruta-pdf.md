# CC-08 / CDCA-41: PDF de programación publicada

Solicitud: https://yostinpenaloza18052.atlassian.net/browse/CDCA-41

Issue: https://github.com/Alan77-bot/rutaec-app/issues/120

Rama local `feature/CDCA-41-hoja-ruta-pdf-chofer`, sobre CC-07 (`6cc87c6`). Implementador Jostin; QA independiente prevista Dario Joel. Este avance cubre el PDF del gerente. **No completa CDCA-41:** la consulta del chofer sigue pendiente de los contratos de rol/sesión CDCA-45 y asignación vigente CDCA-30, ausentes en `origin/develop f48835a` al consultar el 02/12/2026. No se habilitan endpoints ni permisos provisionales del chofer.

## Uso

Gerente → Hoja de ruta → seleccionar grupo → Programación y borradores → recuperar una programación **PUBLICADA** → **Descargar hoja de ruta PDF**. El botón también aparece después de publicar. No se exportan borradores desde este flujo. La descarga no recalcula ni publica viajes.

El archivo incluye cooperativa, grupo guardado, rango, versión finalizada, identificador y hora de emisión en Ecuador continental. La matriz se obtiene de las celdas guardadas e inmutables: fechas, códigos/rutas, unidades/placas, salida y llegada con fecha completa, posiciones de parada y días sin operación. Una sustitución se identifica sin incluir su motivo libre. No contiene nombres, documentos ni pagos de pasajeros.

Formato A3 horizontal con hasta siete fechas por bloque, filas de altura calculada, encabezados repetidos al continuar página y número de página/total. Las fechas restantes forman bloques adicionales. Los cambios posteriores de ruta o bus no recalculan estas celdas históricas. El nombre comercial de cooperativa del encabezado se consulta al emitir; no es un snapshot histórico de identidad.

## API

`GET /api/horarios/planificacion/programaciones/:id/pdf`

Usa la autenticación del router y rol gerente (`cooperativa`); el ámbito se obtiene de la sesión. `consultarProgramacion` filtra por ID y cooperativa antes de generar el contenido. ID inválido devuelve 400, registro ajeno/inexistente 404 y borrador 409. Respuesta `application/pdf`, descarga como `hoja-ruta-UUID.pdf` y `Cache-Control: private, no-store`. No acepta cooperativa o bus proporcionados por el navegador para ampliar acceso.

El frontend utiliza descarga autenticada con fetch, comprueba el tipo de contenido y presenta errores del servidor, incluida sesión expirada, en el panel. Crea una URL temporal del archivo y libera el recurso tras iniciar la descarga. No guarda el PDF en el servidor. No requiere migración SQL.

## Verificación y pendientes

TypeScript backend, lint y compilación frontend completados. Por indicación del usuario no se ejecutaron ahora pruebas funcionales ni inspección visual del PDF. QA debe comparar cada celda con la versión publicada; revisar varias páginas y nombres largos; probar rechazo de borrador, ID ajeno y sesión expirada; confirmar que descargar no modifica registros ni incluye datos de pasajeros. No se declara aprobada la legibilidad hasta revisar un PDF real.

T3/T4 de consulta/revocación del chofer permanecen pendientes de integración de las dependencias. No cerrar CDCA-41 ni declarar completo su alcance por terminar esta descarga. Reversión mediante PR que revierta los commits; no hay archivos almacenados ni cambios de datos que retirar. Sin push ni PR en este avance.
