# CC-05 / CDCA-38: matriz de hoja de ruta por grupo

Solicitud: https://yostinpenaloza18052.atlassian.net/browse/CDCA-38

Issue de seguimiento: https://github.com/Alan77-bot/rutaec-app/issues/117

Rama local `feature/CDCA-38-matriz-hoja-ruta`, sobre CC-01 a CC-04. Implementador: Jostin. QA independiente prevista: Dario Joel. Estado: implementación local; pendiente de pruebas funcionales y revisión. No modifica tablas ni requiere migraciones.

## Uso y alcance

El gerente abre **Hoja de ruta**, selecciona un grupo de buses y un intervalo de 1 a 31 días (cinco por defecto). Conforme a la referencia visual actualizada del solicitante, las columnas contienen fechas y las filas las unidades reales con número y placa. Cada tarjeta de viaje muestra salida, llegada, recorrido y resolución; al seleccionarla se abre su detalle. Hay búsqueda de unidad/placa y navegación al periodo anterior o siguiente. El encabezado y la primera columna permanecen visibles al desplazar la tabla. Los colores utilizan la identidad configurada de la cooperativa.

Las frecuencias autorizadas actuales se combinan con aquellas que tengan viajes históricos en el grupo, aunque hayan sido desautorizadas o desactivadas. Se muestran sus advertencias; no quedan habilitadas para publicar por esa razón. La pertenencia histórica del viaje se consulta mediante su hoja de ruta, no mediante el grupo actual del bus.

Un viaje nocturno continúa en las fechas que ocupa, identificado como «En tránsito» y con la llegada desplazada en días. Se conservan varios turnos o bloqueos parciales en la misma celda, sin sobrescribirlos. Una celda vacía muestra «Sin turno asignado»; no se presenta como descanso registrado. Las horas e intervalos de cada viaje proceden de su agenda guardada. La ruta, el código y la resolución identifican la frecuencia asociada.

Las tarjetas de descanso son amarillas y las de mantenimiento grises. Seleccionar una permite ver fechas, motivo y abrir la gestión existente de bloqueos con unidad y día precargados. La creación y la liberación siguen siendo acciones explícitas y validadas por el servidor. Si solo hay estado actual del bus sin bloqueo fechado, el detalle lo indica: no se reconstruye un estado histórico. Los bloqueos se relacionan con los buses del grupo actual. No se impone un mínimo de días de descanso tomado de la imagen: no existe una regla aprobada que lo respalde.

Consultar o filtrar solo ejecuta lecturas. El formulario existente de generación conserva su botón explícito de publicación por una frecuencia; la propuesta diagonal de todo el grupo y su edición/finalización pertenecen a CC-06 y CC-07. No se inventan asignaciones ni dos paradas fijas cuando faltan datos.

## API

- `GET /api/horarios/planificacion/grupos`: grupos propios, incluidos inactivos para consulta histórica.
- `GET /api/horarios/planificacion?grupo_id=UUID&desde=AAAA-MM-DD&hasta=AAAA-MM-DD`: grupo propio, fechas, filas con celdas por fecha, buses actuales y leyenda.
- Un grupo ajeno devuelve 404. Fechas imposibles, intervalo invertido o mayor de 31 días devuelven 400. Se exige sesión de gerente con cooperativa asignada.
- La consulta sin `grupo_id` conserva la estructura anterior para compatibilidad, con validación estricta del rango.
- El navegador cancela consultas anteriores y vincula los resultados al grupo y rango consultados para impedir mostrar la respuesta anterior bajo filtros nuevos.

## Verificación y pendientes

Completados el 02/12/2026: TypeScript del backend, lint y compilación del frontend; cuatro pruebas automatizadas de transposición sin mutación, múltiples turnos y bloqueos, histórico nocturno, fechas, búsqueda, selección y navegación. El navegador integrado no está disponible en esta sesión, por lo que la revisión visual final en navegador y QA independiente permanecen pendientes. La matriz solo puede mostrar viajes que ya existan. Deben comprobarse además filtros entre cooperativas, cambios de rango, históricos, bloqueos parciales y desplazamiento en móvil contra datos reales de QA.

Reversión: revertir los commits de esta solicitud mediante PR, sin migración ni modificación de datos. No se ha subido esta rama ni abierto PR.
