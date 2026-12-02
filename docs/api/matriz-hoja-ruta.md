# CC-05 / CDCA-38: matriz de hoja de ruta por grupo

Solicitud: https://yostinpenaloza18052.atlassian.net/browse/CDCA-38

Issue de seguimiento: https://github.com/Alan77-bot/rutaec-app/issues/117

Rama local `feature/CDCA-38-matriz-hoja-ruta`, sobre CC-01 a CC-04. Implementador: Jostin. QA independiente prevista: Dario Joel. Estado: implementación local; pendiente de pruebas funcionales y revisión. No modifica tablas ni requiere migraciones.

## Uso y alcance

El gerente abre **Hoja de ruta**, selecciona un grupo de buses y un intervalo de 1 a 31 días. Las columnas contienen fechas completas; las filas contienen frecuencias con código, ruta y horario de referencia. Cada celda muestra la unidad real, placa, horario guardado y estado del viaje. El encabezado y la primera columna permanecen visibles al desplazar la tabla. Los colores utilizan la identidad configurada de la cooperativa.

Las frecuencias autorizadas actuales se combinan con aquellas que tengan viajes históricos en el grupo, aunque hayan sido desautorizadas o desactivadas. Se muestran sus advertencias; no quedan habilitadas para publicar por esa razón. La pertenencia histórica del viaje se consulta mediante su hoja de ruta, no mediante el grupo actual del bus.

Un viaje nocturno continúa en las fechas que ocupa, identificado como «En tránsito» y con la llegada desplazada en días. Una celda vacía muestra «No opera» según los días de la frecuencia actual o «Sin asignar». Las asignaciones reales tienen prioridad sobre ese indicador. El horario del encabezado es de referencia actual; el de cada celda corresponde al viaje guardado.

Las filas Parada, Descanso, Mantenimiento y No disponible se derivan de las asignaciones y bloqueos existentes. Parada significa bus activo sin viaje ni bloqueo durante esa fecha, no una parada intermedia del recorrido. Los índices de estas filas son posiciones de visualización calculadas para el intervalo, no posiciones persistidas de rotación. Si solo hay estado actual del bus sin bloqueo fechado, se indica expresamente: no se reconstruye un estado histórico. Los bloqueos se relacionan con los buses del grupo actual.

Consultar o filtrar solo ejecuta lecturas. El formulario existente de generación conserva su botón explícito de publicación por una frecuencia; la propuesta diagonal de todo el grupo y su edición/finalización pertenecen a CC-06 y CC-07. No se inventan asignaciones ni dos paradas fijas cuando faltan datos.

## API

- `GET /api/horarios/planificacion/grupos`: grupos propios, incluidos inactivos para consulta histórica.
- `GET /api/horarios/planificacion?grupo_id=UUID&desde=AAAA-MM-DD&hasta=AAAA-MM-DD`: grupo propio, fechas, filas con celdas por fecha, buses actuales y leyenda.
- Un grupo ajeno devuelve 404. Fechas imposibles, intervalo invertido o mayor de 31 días devuelven 400. Se exige sesión de gerente con cooperativa asignada.
- La consulta sin `grupo_id` conserva la estructura anterior para compatibilidad, con validación estricta del rango.
- El navegador cancela consultas anteriores y vincula los resultados al grupo y rango consultados para impedir mostrar la respuesta anterior bajo filtros nuevos.

## Verificación y pendientes

Completados: TypeScript del backend, lint y compilación del frontend. No se ejecutaron pruebas funcionales ni de interfaz por indicación del usuario. QA debe comprobar: cuatro frecuencias y dos buses libres, números reales de unidad, filtros entre grupos y cooperativas, cambio de rango, errores de fechas, viajes nocturnos, histórico desautorizado, bloqueos parciales, desplazamiento de tabla y ausencia de publicaciones al consultar. La matriz solo podrá mostrar viajes que ya existan.

Reversión: revertir los commits de esta solicitud mediante PR, sin migración ni modificación de datos. No se ha subido esta rama ni abierto PR.
