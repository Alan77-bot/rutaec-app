# CC-07 / CDCA-40: guardar, recuperar y publicar programación

Solicitud ACS: https://yostinpenaloza18052.atlassian.net/browse/CDCA-40

Issue: https://github.com/Alan77-bot/rutaec-app/issues/119

La descarga del PDF de programaciones publicadas se documenta en [hoja-ruta-pdf.md](hoja-ruta-pdf.md).

Implementador: Jostin; QA independiente prevista: Dario Joel. Rama `feature/CDCA-40-programacion-persistente`, sobre CC-06 (`94c874f`) y dependencias locales CC-01 a CC-05. Implementación local; no push ni PR. No supone aprobación QA ni cierre ACS.

## Recorrido del gerente

1. **Hoja de ruta → grupo → Programación y borradores**.
2. Crear una propuesta diagonal y revisarla. Se puede ordenar frecuencias/buses y sustituir celdas conforme a CC-06.
3. **Guardar borrador** conserva parámetros, sustituciones y celdas en PostgreSQL. Puede contener conflictos previstos para resolverlos después, pero una sustitución inválida es rechazada por el motor. El guardado no crea viajes.
4. Tras recarga o nueva sesión, seleccionar el grupo y recuperar la programación desde **Programaciones guardadas**. La lista muestra los últimos 100 registros del grupo, con rango, estado y versión. La consulta individual conserva acceso mediante su ID.
5. Al editar, recalcular y guardar con la versión recuperada. Otra sesión no puede sobrescribir una versión nueva. Grupo y rango son fijos para un borrador guardado; **Nueva programación** permite otro rango. Solo existe un registro por grupo y rango exacto, conservando los publicados.
6. **Revisar y publicar** requiere el borrador guardado sin conflictos y sin cambios pendientes. La confirmación muestra rango y número de salidas. Se valida nuevamente la versión de configuración y disponibilidad.
7. Publicado queda de solo lectura, con los IDs de viajes vinculados. **Actualizar hoja** consulta las asignaciones publicadas. No hay acción de borrar o reprogramar servicios vendidos desde este editor. El botón separado de publicación de una frecuencia conserva su funcionamiento anterior.

Cambiar datos sin guardar y cerrar el editor descarta únicamente esos cambios locales. Los registros guardados permanecen. Si el rango ya comenzó en el pasado, se conserva la consulta del borrador; para una propuesta futura se crea un rango nuevo. El motor mantiene la regla de no generar programación retroactiva.

## Contrato API

Todas las rutas exigen sesión de gerente y cooperativa de la sesión:

| Método/ruta bajo `/api/horarios/planificacion` | Propósito |
| --- | --- |
| GET `/programaciones?grupo_id=UUID` | Listar grupo propio, últimos 100 |
| GET `/programaciones/:id` | Recuperar entrada, propuesta y vínculos a viajes |
| POST `/programaciones` | Crear con `clave_guardado` UUID y `entrada` |
| PUT `/programaciones/:id` | Editar borrador con `version` entera esperada, `clave_guardado` y `entrada` |
| POST `/programaciones/:id/publicar` | Finalizar con `version` entera esperada y `clave_publicacion` UUID |

`entrada` contiene grupo, fechas, órdenes de buses/frecuencias, cierre, sustituciones y `version` SHA-256 de la propuesta calculada. No confundir esta huella de configuración con la versión entera del registro guardado. El servidor recalcula las celdas: no acepta celdas o precios arbitrarios del navegador. Claves o IDs inválidos devuelven 400, registros ajenos 404 y conflicto de versión/disponibilidad/estado 409.

Crear con la misma clave de guardado y entrada devuelve el registro previo. Reutilizarla con otros datos es un conflicto. Actualizar requiere la versión actual; una respuesta perdida se recupera consultando el registro, sin sobrescribirlo. Una programación publicada devuelve siempre sus mismos vínculos de viajes al reintentar finalizar, incluso si el primer intento agotó la respuesta del cliente. Una clave de publicación no se puede usar para otra programación de la misma cooperativa.

## Transacción de publicación

Se bloquean la cooperativa, el borrador, el grupo, buses y filas de configuración relevantes en la transacción. Los bloqueos de padres también impiden nuevas filas dependientes durante la finalización. Las lecturas posteriores a la espera usan ReadCommitted, para observar la publicación anterior antes de revalidar. Se vuelve a comprobar la huella, la agenda y todos los conflictos del motor. El cierre de ventas se comprueba también antes del cierre de la transacción.

Cada celda operativa crea hoja publicada si hace falta, agenda, viaje inicialmente borrador, paradas, copia de asientos y tarifas congeladas, y cambia el viaje a publicado. Paradas de rotación y días sin operación no crean viajes. Se guardan vínculos únicos `(programacion_id, fecha, posicion)` y `viaje_id`. Solo entonces se marca PUBLICADA y se incrementa la versión. Todo ocurre dentro de la misma transacción: cualquier error revierte también las primeras celdas, hojas nuevas y vínculos. No hay capturas de error por celda que permitan continuar parcialmente.

Los intentos sobre un mismo borrador se serializan y, después de publicar, recuperan los mismos IDs. Una excepción de concurrencia se trata conservadoramente: consultar el resultado confirmado si ya existe o devolver conflicto para revisión. No hay reintento automático que cambie la propuesta aprobada. El tiempo máximo de la transacción es 120 segundos; la capacidad de rangos/grupos grandes debe evaluarse en QA.

## Base de datos y despliegue

Aplicar `database/init/rutaec_programaciones.sql` después de las migraciones anteriores. Añade `programaciones`, `programacion_viajes`, claves foráneas, checks, unicidades y trigger que impide modificar/eliminar una programación publicada. No reescribe viajes, asientos, reservas ni ventas anteriores. Prisma refleja las tablas y relaciones; el SQL instala los checks y trigger adicionales. Compose incluye el script 09 para bases nuevas; CI lo aplica antes de la suite general.

En la base local existente se aplicó la migración con respaldo previo completo en `%TEMP%/rutaec-cc07-respaldo-20261202.sql`. No se borró el volumen Docker. Este hecho no constituye ensayo de restauración ni prueba funcional. Bases existentes requieren ejecutar el script; reconstruir imágenes por sí solo no ejecuta scripts init sobre volúmenes ya creados.

Reversión: revertir código mediante PR y conservar tablas aditivas e históricos. Antes de intervenir datos, respaldar tablas y vínculos, revisar reservas posteriores y autorizar cualquier corrección. No borrar programaciones publicadas ni restaurar toda la base sobre ventas posteriores. Las programaciones previas no se importan automáticamente al nuevo editor.

## Verificación pendiente

Actualización 02/12/2026, PR #123: la suite `entrega-operativa.integration.test.ts` comprobó recuperación de borrador, guardado idempotente, dos publicaciones concurrentes con los mismos IDs, inmutabilidad de publicado, snapshots de tarifas y rechazo de un conflicto de agenda en la última fecha sin vínculos de publicación parcial. Cinco casos integrados CDCA-36/37/40/42 pasaron en copia QA aislada. Continúan pendientes QA independiente, capacidad con rangos grandes y los demás escenarios no cubiertos; no se declara cierre ACS.

Generación Prisma, TypeScript, lint y compilación completados. Por indicación del usuario no se ejecutan ahora pruebas funcionales, visuales ni de concurrencia. QA debe completar T1–T7: recuperación tras sesión, doble clic/peticiones paralelas y mismos IDs, error en última celda sin viajes parciales, agenda/estado cambiado, versión vieja, otra cooperativa y preservación de publicado con reservas. También debe ensayar restauración, reinstalación/reaplicación de SQL y capacidad con rangos grandes. No registrar QA aprobada ni cerrar la solicitud hasta disponer de evidencias.
