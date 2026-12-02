# CC-08 / CDCA-41: PDF de programación publicada

Solicitud: https://yostinpenaloza18052.atlassian.net/browse/CDCA-41

Issue: https://github.com/Alan77-bot/rutaec-app/issues/120

Rama local `feature/CDCA-41-hoja-ruta-pdf-chofer`, sobre CC-07 (`6cc87c6`). Implementador Jostin; QA independiente prevista Dario Joel. El primer avance cubría solo el PDF del gerente. El 02/12/2026 se incorporó `origin/develop 2bbd4a8` mediante `5a0be48`: los contratos de rol/sesión CDCA-45 y asociación general CDCA-30 ya están disponibles. Esta continuación añade la asignación efectiva y consulta del chofer. No incluye lector QR ni finalización manual de viajes.

## Uso

Gerente → Hoja de ruta → seleccionar grupo → Programación y borradores → recuperar una programación **PUBLICADA** → **Descargar hoja de ruta PDF**. El botón también aparece después de publicar. No se exportan borradores desde este flujo. La descarga no recalcula ni publica viajes.

El archivo incluye cooperativa, grupo guardado, rango, versión finalizada, identificador y hora de emisión en Ecuador continental. La matriz se obtiene de las celdas guardadas e inmutables: fechas, códigos/rutas, unidades/placas, salida y llegada con fecha completa, posiciones de parada y días sin operación. Una sustitución se identifica sin incluir su motivo libre. No contiene nombres, documentos ni pagos de pasajeros.

Formato A3 horizontal con **unidades en filas y hasta cinco fechas por bloque**, como en la nueva hoja visual; recorrido, resolución disponible, salida y llegada dentro de cada celda. Las paradas propuestas se resaltan en amarillo y se distinguen de bloqueos de descanso. Usa filas de altura calculada, encabezados repetidos al continuar página y número de página/total. Las fechas restantes forman bloques adicionales. Los cambios posteriores de ruta o bus no recalculan estas celdas históricas. El nombre comercial y color de cooperativa del encabezado se consultan al emitir; no son un snapshot histórico de identidad. Las programaciones anteriores que no guardaban resolución siguen mostrando su identificación de frecuencia sin inventar datos.

## API

`GET /api/horarios/planificacion/programaciones/:id/pdf`

Usa la autenticación del router y rol gerente (`cooperativa`); el ámbito se obtiene de la sesión. `consultarProgramacion` filtra por ID y cooperativa antes de generar el contenido. ID inválido devuelve 400, registro ajeno/inexistente 404 y borrador 409. Respuesta `application/pdf`, descarga como `hoja-ruta-UUID.pdf` y `Cache-Control: private, no-store`. No acepta cooperativa o bus proporcionados por el navegador para ampliar acceso.

El frontend utiliza descarga autenticada con fetch, comprueba el tipo de contenido y presenta errores del servidor, incluida sesión expirada, en el panel. Crea una URL temporal del archivo y libera el recurso tras iniciar la descarga. No guarda el PDF en el servidor. No requiere migración SQL.

## Verificación y pendientes

El 02/12/2026 se ejecutaron diez casos API/SQL en `rutaec_chofer_viajes_pruebas`, incluidos los rechazos de PDF borrador, cooperativa ajena, chofer, ID inválido y ausencia de sesión; se verificaron tipo PDF, caché privada y ausencia de escrituras. Se exportó una matriz sintética de 24 frecuencias y ocho fechas: seis páginas A3 renderizadas con Poppler e inspeccionadas visualmente, con encabezados y filas completas. El fixture publicado permanece inmutable en esa base aislada; no corresponde a programación real. Evidencias locales en `.qa-cdca41/`, excluidas de Git.

La suite general de backend pasó 212 pruebas (15 casos optativos omitidos) y las 60 pruebas existentes de frontend pasaron. Cinco pruebas adicionales de interfaz cubren recorrido, retiro visible, cambio de sesión, guardado y conflicto de asignación. TypeScript, lint y compilación frontend correctos. Son verificaciones del implementador; no sustituyen la revisión independiente, el CI remoto ni la comprobación manual en el navegador de la versión desplegada. Mantener Implementing hasta completar PR, integración, QA y revisión posterior. No se ha actualizado la aplicación Docker habitual ni su base de datos con esta continuación.

Actualización de diseño del 02/12/2026: dos pruebas adicionales verifican render sin mutación y rechazo de borradores. Se generó un PDF sintético de 26 unidades y ocho días con el formato por unidades: seis páginas A3 renderizadas e inspeccionadas, sin cortes de filas ni superposición. Evidencias `hoja-unidades-qa.pdf` y `unidades-1.png` a `unidades-6.png` en la carpeta local excluida. La suite frontend actualizada pasó 73 casos, incluidos los de las matrices y solo lectura. No representa aprobación de QA ni integración remota.

## Asignación efectiva y panel del chofer

Flota de buses → registrar/verificar un chofer → asociarlo a su unidad. Al publicar por programación individual, rotación o borrador persistido, si existe exactamente un chofer activo/verificado de la unidad, se guarda también su asignación al viaje dentro de la misma transacción. Si no hay ninguno o hay varios, el gerente elige después; no se selecciona personal arbitrariamente ni se bloquea la venta por carecer de asignación.

Hoja de ruta → celda de un viaje publicado → **Asignar chofer**. El diálogo muestra candidatos de esa unidad e historial. Cambiar la selección sustituye al anterior; **Sin chofer** retira el permiso. Guardar exige la asignación que la pantalla consultó: un cambio concurrente responde 409 y pide recargar. Los viajes antiguos no se asignan masivamente al aplicar la migración ni por incorporar a un chofer nuevo al bus.

Chofer → **Tus viajes asignados** → fechas → **Ver recorrido y paradas**. Muestra frecuencia, unidad, placa, estado y fechas completas de salida/llegada en Ecuador continental; no entrega compras, documentos ni pagos. La lista se renueva cada 30 segundos y al volver a la ventana; la API revalida cada petición. Un dato ya mostrado en el navegador puede permanecer hasta la siguiente actualización, pero no concede nuevas lecturas después de revocar.

| Método y ruta | Alcance |
|---|---|
| `GET /api/horarios/planificacion/viajes/:id/chofer` | Gerente propio: candidatos, asignación actual e historial |
| `PUT /api/horarios/planificacion/viajes/:id/chofer` | Gerente propio y origen autorizado; `{usuario_id: UUID o null, asignacion_actual_id: UUID o null}` |
| `GET /api/chofer/viajes?desde=AAAA-MM-DD&hasta=AAAA-MM-DD` | Chofer de sesión, rango de 1 a 31 días; por defecto hoy; incluye viajes en tránsito |
| `GET /api/chofer/viajes/:id` | Chofer efectivamente asignado, con paradas operativas |

La vista `viajes_chofer_autorizados` exige coincidencia de persona, cooperativa, viaje y bus, asociación general no retirada, cuenta activa/verificada, membresía activa CHOFER y relación efectiva no retirada/vencida. La vigencia termina al finalizar el viaje; un viaje cancelado tampoco se entrega. Retirar y recrear la asociación general no reactiva viajes ligados a la asociación anterior. Se conserva historial y actor; un identificador ajeno devuelve 404. La API no acepta IDs de persona/cooperativa del navegador para ampliar el alcance del chofer. No se abre acceso a las rutas generales de boletos.

## Instalación y reversión

En una base existente, respaldar y aplicar con `ON_ERROR_STOP=1`, en orden: `rutaec_rol_chofer.sql`, `rutaec_personal_bus.sql`, `rutaec_viajes_chofer.sql` después del esquema general. La descarga PDF requiere además `rutaec_programaciones.sql` de CDCA-40. La nueva migración es aditiva y se comprobó su reaplicación. Regenerar Prisma y reconstruir backend/frontend. Los volúmenes existentes no vuelven a ejecutar los scripts de inicialización de Docker.

Revertir por PR las rutas/vistas de interfaz y los puntos de publicación correspondientes; conservar tabla e historial si contienen asignaciones utilizadas. No borrar volúmenes, retirar roles ni eliminar datos para volver a una versión anterior. El PDF sigue sin almacenarse en el servidor. La prueba automatizada se reproduce con `RUTAEC_TEST_CHOFER_VIAJES=1`, `DATABASE_URL` hacia localhost y una base cuyo nombre termine en `_chofer_viajes_pruebas`, con esquema, catálogo, configuración, ventanilla, fixtures sintéticos y migraciones indicadas. Desde backend: `node --import tsx --test src/modules/horarios/chofer-viajes.integration.test.ts`. CI prepara su propia copia.
