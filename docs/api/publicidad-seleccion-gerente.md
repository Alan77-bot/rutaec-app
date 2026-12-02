# PUB-01 / CDCA-42: frecuencias patrocinadas del gerente

Solicitud: https://yostinpenaloza18052.atlassian.net/browse/CDCA-42

Issue: https://github.com/Alan77-bot/rutaec-app/issues/121

Rama `feature/CDCA-42-seleccion-patrocinio`, sobre los cambios locales anteriores. Implementador Jostin; QA independiente prevista Dario Joel. Contrato [PUB-03](publicidad-cupos.md) integrado en develop y reutilizado sin duplicar límites ni la vista de exposición. La portada PUB-02 y el servicio público PUB-04 pertenecen a los otros integrantes.

## Uso

Gerente → **Frecuencias patrocinadas**. Buscar por código/ruta y marcar o retirar una selección manual. Los cambios se guardan al marcar, sin botón de guardado adicional. La tabla muestra estado de frecuencia, selección conservada y exposición efectiva según `v_publicidad_frecuencias`. No confirma por sí sola que la portada PUB-02/04 ya esté integrada.

El contrato, modalidad, cupo y fechas son de solo lectura. Sin contrato, deshabilitado, cooperativa inactiva o fuera de vigencia, no se pueden añadir selecciones. Las ya guardadas permanecen y se pueden retirar. Una frecuencia inactiva seleccionada sigue consumiendo cupo manual hasta retirarla, pero no aparece en la vista efectiva.

En LIMITADA, disponibles = cupo - selecciones guardadas. En TODAS, todas las frecuencias activas se incluyen automáticamente, también las nuevas; no se insertan selecciones manuales nuevas. Se conservan las antiguas y pueden retirarse para regularizar una futura reducción. Retirar una selección en TODAS no retira la exposición automática. Cambiar el contrato sigue siendo tarea del administrador.

## API y concurrencia

- `GET /api/publicidad/selecciones`: permiso, contadores y frecuencias propias con `seleccionada` y `publicitada`, en una lectura RepeatableRead. Caché privada no-store.
- `PUT /api/publicidad/selecciones/:frecuenciaId`: únicamente `{seleccionada: boolean}`. No acepta cooperativa ni modificaciones de cupo/modalidad/fechas. Exige rol gerente y ámbito de la sesión; frecuencia ajena/inexistente devuelve 404.
- La escritura conserva el control de origen del router de publicidad. Antes de tocar selecciones, toma bloqueo compartido de cooperativa y luego exclusivo del permiso; coordina el orden externo con administración para evitar el interbloqueo del FK al insertar. Después consulta/bloquea la frecuencia propia y aplica el estado deseado. Se reutilizan además los triggers de PUB-03 como control en BD.
- Añadir valida vigencia, actividad, modo LIMITADA y cupo. Repetir un estado ya existente devuelve la consulta actual sin nueva fila ni evento. Retirar funciona aun vencido/deshabilitado o en TODAS. Los límites y visibilidad siguen procediendo del permiso y vista aprobados.
- Los contadores de la respuesta se recuperan después de confirmar la transacción, con snapshot consistente. Otra sesión puede modificarlos después; la interfaz ofrece Actualizar y el servidor siempre revalida cada escritura.

## Auditoría y despliegue

`rutaec_publicidad_selecciones.sql` añade únicamente `publicidad_selecciones_historial`, con cooperativa/frecuencia, actor, nuevo estado, hora y snapshot del permiso. Se inserta junto al cambio de selección en la misma transacción; reintentos idempotentes no crean eventos extra. No se inventa historial anterior. No se crea otra tabla de cupos ni se modifica la vista.

En la base local se respaldó previamente en `%TEMP%/rutaec-pub01-respaldo-20261202.sql` y se instalaron PUB-03 y el historial. No se asignaron contratos, cupos ni frecuencias de prueba. Compose incluye publicidad (10) e historial (11) para nuevas bases; CI instala el historial después del contrato. En bases existentes aplicar SQL explícitamente; reiniciar Docker no reaplica init.

Prisma refleja el historial conforme al patrón de tablas de publicidad; los FK e índice los instala el SQL. Reversión mediante PR conservando tablas/eventos y las selecciones existentes; no restaurar toda la base sobre ventas posteriores ni borrar auditoría. Para suspender exposición utilizar el contrato administrativo, sin inventar reglas paralelas.

## Verificación pendiente

Actualización 02/12/2026, PR #123: la suite `entrega-operativa.integration.test.ts` comprobó por HTTP/SQL selección concurrente de dos frecuencias con un solo cupo (200/409), contador final uno, repetición idempotente sin otro evento de auditoría, denegación a cooperativa ajena y rechazo de manipulación del cupo por el gerente. Cinco casos integrados CDCA-36/37/40/42 pasaron en copia aislada. Permanecen pendientes QA independiente y los demás modos/vigencias indicados abajo.

Generación Prisma, TypeScript, lint y compilación frontend completados. No se ejecutaron pruebas funcionales o visuales por indicación del usuario. QA debe verificar T1–T6: dos cupos con tercera selección simultánea, retiro repetido, ámbito ajeno, permiso vencido/ausente, recarga de selección y vista, TODAS con nuevas frecuencias y retorno a LIMITADA, reducción concurrente y cambio de vigencia. No reutilizar los resultados anteriores de CDCA-31 como prueba de estos endpoints nuevos. Sin push ni PR, aprobación QA ni cierre ACS.
