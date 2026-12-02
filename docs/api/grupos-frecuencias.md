# CC-03 / CDCA-36: frecuencias autorizadas por grupo

Issue: [#115](https://github.com/Alan77-bot/rutaec-app/issues/115). Implementación: Jostin Peñaloza. QA independiente prevista: Dario Joel.

## Alcance

Una frecuencia puede estar autorizada para varios grupos, y un grupo puede operar varias frecuencias. Ambas entidades deben pertenecer a la misma cooperativa. No se deduce la autorización del nombre ni del tipo urbano/interprovincial: el gerente selecciona explícitamente los servicios permitidos para cada grupo.

En **Grupos de buses**, registrar/editar grupos conserva su formulario anterior. La acción **Frecuencias autorizadas** abre la selección con código, ruta, salida y resolución. Se pueden retirar autorizaciones sin eliminar viajes. No se asignan frecuencias automáticamente a grupos existentes. Un grupo vacío no puede generar viajes nuevos.

## API

Solo gerente autenticado (`cooperativa`), siempre usando la cooperativa de su sesión:

- `GET /api/horarios/grupos-frecuencias`: grupos propios, sus IDs autorizados y catálogo propio de frecuencias. `disponible` exige frecuencia/ruta activas y resolución vigente en la fecha de Ecuador continental.
- `PUT /api/horarios/grupos-frecuencias/:grupoId`: `{ "frecuencia_ids": ["UUID"] }`. Reemplaza el conjunto en una transacción, elimina duplicados y valida pertenencia/actividad/vigencia. Máximo 500 selecciones. Lista vacía retira todas las autorizaciones. Grupo inactivo solo admite vaciar el conjunto.

Un fallo al consultar el catálogo impide guardar una selección vacía accidental. Al cambiar de frecuencia en programación se limpian los buses seleccionados. Tanto programación manual como rotación solo ofrecen buses del grupo activo autorizado, con los demás requisitos de operación habituales.

El servidor vuelve a validar el grupo y su autorización dentro de la transacción que programa cada día. Bloquea el bus y comparte el bloqueo de grupo/autorización con la publicación. La API de configuración bloquea el grupo para serializar cambios. Un trigger también rechaza la publicación o sustitución de bus/frecuencia sin autorización, incluso si se omiten los filtros de interfaz. La validación de resolución por fecha de salida permanece en el publicador existente. Retirar vínculos no borra ni cambia viajes publicados, ventas ni boletos; las actualizaciones ajenas a la asignación de un viaje ya publicado conservan su comportamiento anterior.

## Base de datos y despliegue local

Aplicar `database/init/rutaec_grupos_frecuencias.sql` a bases existentes después de respaldo. En bases nuevas Compose monta el archivo y CI lo incluye en inicialización. Es aditivo/idempotente: tabla puente con claves compuestas por cooperativa, índices y trigger; sin backfill de autorizaciones ni cambios al histórico. Ejecutar `npx prisma generate` para actualizar el cliente de esta rama.

El script de datos sintéticos de viajes autoriza únicamente su par concreto grupo/frecuencia para poder seguir publicando sus fixtures; no se ejecutó sobre la base del usuario ni autoriza grupos operativos automáticamente.

El 02/12/2026 se guardó un respaldo local en TEMP de grupos, frecuencias y viajes, se aplicó la migración a la base local y se reconstruyeron los servicios. No se configuraron autorizaciones en nombre del gerente ni se ejecutaron pruebas funcionales. Para habilitar nuevas programaciones, el gerente debe elegir las frecuencias de cada grupo en la interfaz.

Reversión mediante PR. Conservar tabla y vínculos para no perder configuración. Retirar el trigger solo durante una reversión coordinada y revisada de aplicación/BD; no deshabilitar la comprobación manteniendo la aplicación nueva en producción. No restaurar ventas posteriores ni borrar viajes para resolver una autorización.

## Estado de validación

Por solicitud de Jostin se aplazaron las pruebas funcionales y no se añadieron ni ejecutaron nuevas suites. Se comprobó TypeScript de backend, compilación y lint de frontend. Pendiente verificar selección/vaciado, duplicados, cooperativas ajenas, inactivos, vigencia, publicación manipulada, concurrencia y conservación de viajes/boletos después de retirar una autorización. QA independiente y cierre ACS pendientes. No marcar este cambio como probado ni listo para integración hasta completar esas verificaciones.

Rama local: `feature/CDCA-36-grupos-frecuencias`, dependiente de las ramas propias CC-01 y CC-02 aún sin integrar. Presentar el diff específico de CC-03 cuando se suban los PR, en ese orden. No modificar directamente main ni develop.
