# CC-01: rutas, paradas y frecuencias

Solicitud: CDCA-34. Issue: [#113](https://github.com/Alan77-bot/rutaec-app/issues/113).
Base: `develop` en `c4c5f7d`. Rama: `feature/CDCA-34-rutas-frecuencias`.
Implementación: Jostin Peñaloza. QA independiente prevista: Dario Joel.

## Preparación

Usar una base de desarrollo con catálogo de terminales de ciudades distintas, una cooperativa y su gerente, y una resolución vigente de esa cooperativa. Utilizar datos sintéticos; no hay nuevas migraciones ni hay que eliminar volúmenes. Con frontend y backend en ejecución, iniciar sesión como gerente. Si se usan imágenes Docker compiladas, reconstruir los servicios de aplicación para ver el código actualizado.

## Prueba manual para el gerente

1. Abrir **Rutas y frecuencias** desde el menú izquierdo. Debe existir una sola entrada para esa gestión. Los enlaces antiguos de Rutas y Frecuencias también deben abrirla.
2. Pulsar **Nuevo recorrido y frecuencia**. Mantener **Crear un recorrido nuevo**. Escribir un nombre distinto, por ejemplo `QA Ambato–Latacunga nocturno`.
3. Elegir terminales de Ambato y Latacunga. Origen: 0 minutos. Destino: 120 minutos. Para probar una intermedia, seleccionar otra ciudad a los 60 minutos. Los valores son acumulados: no sumar 60 + 120.
4. Escribir un código libre, por ejemplo `QA-AMB-LAT-2330`, elegir una resolución vigente, salida **23:30** y los días de operación. La llegada debe mostrar **01:30 (+1 día)**.
5. Guardar. Debe aparecer una fila con recorrido, código, resolución, paradas, salida, llegada y días. La pestaña de red debe mostrar un solo POST a `/api/rutas/servicios`, sin POST previo a rutas.
6. Pulsar **Editar**. Cambiar salida a **22:30** y días. La llegada debe ser **00:30 (+1 día)**. Guardar y recargar: los cambios deben permanecer. Las paradas del recorrido utilizado se muestran bloqueadas.
7. Crear otra frecuencia eligiendo **Usar un recorrido existente**, con otro código. Debe reutilizar el recorrido sin duplicarlo. Los recorridos antiguos sin frecuencias también se pueden elegir.
8. Buscar por nombre, código y resolución. Quitar el filtro y comprobar que vuelven todas las filas.
9. Desactivar y activar una frecuencia. En **Recorridos registrados**, desactivar/activar un recorrido. Un recorrido inactivo no debe poder elegirse para un alta nueva.

## Casos de error y seguridad

| Caso | Acción | Resultado esperado |
|---|---|---|
| T3a | Repetir una terminal o poner minutos que no aumentan | Rechazo; ningún alta parcial |
| T3b | Intentar guardar sin días o con hora inválida | Rechazo; se conservan los datos para corregir |
| T4a | Enviar una resolución ajena/inexistente desde la API en el entorno de pruebas | Rechazo y ausencia de la ruta nueva en PostgreSQL |
| T4b | Crear otro recorrido usando un código de frecuencia ya existente | `409`; tampoco se conserva el recorrido nuevo |
| T5 | Intentar usar un `ruta_id` o editar una frecuencia de otra cooperativa | `403`; sin escrituras en la otra cooperativa |
| T6 | Enviar por API cambios de paradas de un recorrido utilizado | `409`; mismos identificadores y tiempos de paradas |
| T6b | Intentar sustituir la ruta de una frecuencia existente | `409`; se mantienen las referencias históricas |

No realizar estas manipulaciones sobre ventas reales. La suite automatizada cubre estos rechazos con dobles de transacción; la suite de PostgreSQL comprueba persistencia y rollback real.

## Comandos de comprobación

Desde `backend`: `npm run typecheck` y `npm test`.
Desde `frontend`: `npm run lint`, `npm test` y `npm run build`.

La suite `backend/src/modules/rutas/servicio-operativo.integration.test.ts` requiere `RUTAEC_TEST_DB=1`, PostgreSQL local y una base cuyo nombre termine en `_ci` o `_cdca34_pruebas`, inicializada con el esquema y catálogo del repositorio. Crea terminales y cooperativas sintéticas con UUID únicos y limpia exclusivamente sus registros. Regenerar antes el cliente con `npx prisma generate` para evitar campos de otras ramas en el código generado. El CI existente usa `rutaec_ci` y ya establece esta variable. No configurar la prueba contra la base habitual.

## Estado de evidencias

Se ejecutaron las pruebas del servicio compuesto (10 casos) y del formulario/cliente HTTP (5 casos). La suite completa de frontend pasó 26 pruebas; lint y compilación también pasaron. El 02/12/2026 se inició Docker y pasaron las tres pruebas reales contra PostgreSQL 17 en `rutaec_cdca34_pruebas`, puerto 55434: alta/edición y conservación de paradas; rollback por resolución ajena; rollback por código duplicado. Se verificó el esquema real de paradas mediante su clave compuesta y se corrigió la preparación para crear terminales propias. El cliente Prisma se regeneró desde el esquema de esta rama. La revisión visual en navegador sigue pendiente; estos resultados no constituyen aprobación independiente de QA.

La suite completa de backend ejecutada durante el desarrollo pasó 176 pruebas, sin fallos, y omitió 15 casos/suites según sus condiciones de integración. Después se agregó la comprobación del filtro por cooperativa: los 10 casos del servicio compuesto y `npm run typecheck` pasaron sobre la versión final. La ejecución inicial de algunos tests HTTP fue bloqueada por el sandbox (`EACCES` en localhost); la repetición con acceso local autorizado pasó. El build de frontend conserva el aviso de tamaño de bundle superior a 500 kB; no impide compilar.

La integración, revisión independiente, aprobación de QA y cierre ACS siguen pendientes. Para revertir la entrega, preparar un PR que revierta sus commits; no borrar rutas ni restaurar toda la base sobre operaciones posteriores.
