# CC-06 / CDCA-39: propuesta diagonal y sustitución por celda

Solicitud: https://yostinpenaloza18052.atlassian.net/browse/CDCA-39

Issue de seguimiento: https://github.com/Alan77-bot/rutaec-app/issues/118

La persistencia y publicación añadidas en CC-07 se documentan en [programacion-persistente.md](programacion-persistente.md).

Implementador Jostin; QA independiente prevista Dario Joel. Rama `feature/CDCA-39-rotacion-diagonal` sobre CC-05 local (`9b7150f`), con los cambios CC-01 a CC-04. No modifica main ni develop; sin push ni PR. Sin migración SQL.

## Flujo local

1. Gerente → Hoja de ruta → seleccionar grupo → **Proponer rotación diagonal**.
2. Ordenar frecuencias y buses mediante las flechas. Quitar/agregar elementos antes de calcular. Se requieren de 1 a 50 frecuencias y buses distintos, al menos tantos buses como frecuencias. Los buses sobrantes crean posiciones de parada.
3. Seleccionar un intervalo de 1 a 31 días desde hoy y el cierre de ventas. Pulsar **Calcular propuesta** no publica ni guarda viajes.
4. Revisar la propuesta con **unidades en filas y fechas en columnas**, igual que la hoja publicada. Las tarjetas muestran recorrido, resolución, salida y llegada; las paradas propuestas son amarillas y los conflictos rojos con sus motivos. Una parada propuesta no equivale a un descanso registrado. No se mueve silenciosamente otro bus.
5. Seleccionar la tarjeta o **Sustituir bus** permite elegir un bus del mismo grupo con motivo de 5 a 300 caracteres. Se conserva la fecha y posición originales del motor aunque cambie la fila visual. El bus de reserva aparece como otra unidad y el desplazado queda sin turno en esa propuesta; no se inventa un turno para rellenarlo. El servidor vuelve a validar toda la propuesta y rechaza sustituciones conflictivas o con datos base desactualizados. Para mantener intactas las demás celdas, usar un bus de reserva fuera del orden inicial; no se hacen intercambios automáticos.
6. Cerrar descarta la propuesta en memoria. Guardado, edición compartida y publicación final son CC-07. El botón separado **Publicar una frecuencia** conserva la funcionalidad anterior y sí publica; no corresponde a esta propuesta diagonal.

## Patrón

El motor puro `patronDiagonal` asigna `buses[((posición - día) % N + N) % N]`. Avanza cada día calendario; una frecuencia que no opera conserva la posición y no produce una asignación publicable.

Ejemplo esperado, **no evidencia de prueba ejecutada**:

| Posición | Día 1 | Día 2 | Día 3 | Día 4 | Día 5 | Día 6 |
| --- | --- | --- | --- | --- | --- | --- |
| F1 | 40 | 45 | 44 | 43 | 42 | 41 |
| F2 | 41 | 40 | 45 | 44 | 43 | 42 |
| F3 | 42 | 41 | 40 | 45 | 44 | 43 |
| F4 | 43 | 42 | 41 | 40 | 45 | 44 |
| P1 | 44 | 43 | 42 | 41 | 40 | 45 |
| P2 | 45 | 44 | 43 | 42 | 41 | 40 |

## API y controles

`POST /api/horarios/planificacion/propuesta`, autenticación de gerente, cooperativa determinada por la sesión. Solo lee mediante snapshot RepeatableRead.

Entrada: `grupo_id`, `desde`, `hasta`, `bus_ids` y `frecuencia_ids` en orden, `minutos_cierre` (0–1440). Opcional: `version` y `sustituciones: [{fecha, posicion, bus_id, motivo}]`; posición basada en cero. No se aceptan IDs duplicados o ajenos al grupo, sustituciones duplicadas ni fechas inválidas.

Salida: `version`, grupo, fechas, celdas, cantidad de conflictos y `publicados: 0`. Las celdas incluyen bus previsto, ID original, frecuencia, salida/llegada ISO, motivos y estado PROPUESTO/PARADA/NO_OPERA/CONFLICTO. Un bus indicado en una celda CONFLICTO es candidato, no asignación aceptada.

La versión SHA-256 resume parámetros base y snapshot ordenado de grupo, autorizaciones, buses/asientos, frecuencias/rutas/resoluciones/tarifas, categorías y agenda pertinente. Las sustituciones requieren la versión anterior; cambios de agenda o configuración producen 409 y exigen recalcular. El vencimiento del cierre de ventas se comprueba con la hora del servidor en cada petición. No hay borrador compartido: la concurrencia entre editores de una programación guardada corresponde a CC-07.

Validaciones de la propuesta: grupo activo, frecuencias autorizadas, estado del bus, ruta/frecuencia activa, vigencia de resolución por fecha, duración, asientos completos y pisos válidos, tarifas/categorías configuradas, cierre futuro, viaje ya existente, agenda activa y solapamientos entre celdas incluidas continuaciones nocturnas. Las posiciones de parada no crean registros de agenda ni descanso; se muestran conflictos si el bus ya está ocupado. La disponibilidad vuelve a requerir validación transaccional al publicar en CC-07: esta propuesta no reserva buses.

## Verificación, entrega y reversión

Verificación local del 02/12/2026: pruebas del patrón de seis buses/seis días y cuatro buses/cinco días; pruebas de agrupación sin mutación, sustituciones que conservan posición, reservas y duplicados conflictivos, y selección de la tarjeta correcta. TypeScript backend, lint y compilación frontend completados. QA independiente y revisión visual en navegador pendientes (navegador integrado no disponible). QA debe completar T1 a T7 del Registro ACS: conflictos, sustitución válida/inválida, noche y solapamientos y versión. La prueba de edición concurrente de un borrador compartido corresponde a CC-07.

No hay autorización de QA ni cierre ACS implícitos. Reversión mediante PR que revierta los commits del cambio; al ser cálculo sin persistencia, no hay datos de programación que borrar. Mantener trazabilidad de dependencia entre ramas locales antes de abrir los PR hacia develop.
