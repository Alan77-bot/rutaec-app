# CC-06 / CDCA-39: propuesta diagonal y sustitución por celda

Solicitud: https://yostinpenaloza18052.atlassian.net/browse/CDCA-39

Issue de seguimiento: https://github.com/Alan77-bot/rutaec-app/issues/118

La persistencia y publicación añadidas en CC-07 se documentan en [programacion-persistente.md](programacion-persistente.md).

Implementador Jostin; QA independiente prevista Dario Joel. Rama `feature/CDCA-39-rotacion-diagonal` sobre CC-05 local (`9b7150f`), con los cambios CC-01 a CC-04. No modifica main ni develop; sin push ni PR. Sin migración SQL.

## Flujo local

1. Gerente → Hoja de ruta → seleccionar grupo → **Proponer rotación diagonal**.
2. Ordenar frecuencias y buses mediante las flechas. Quitar/agregar elementos antes de calcular. Se requieren de 1 a 50 frecuencias y buses distintos, al menos tantos buses como frecuencias. Los buses sobrantes crean posiciones de parada.
3. Seleccionar un intervalo de 1 a 31 días desde hoy y el cierre de ventas. Pulsar **Calcular propuesta** no publica ni guarda viajes.
4. Revisar conflictos. Cada celda incompatible muestra «Sin asignar», el bus previsto y motivos. No se mueve silenciosamente otro bus.
5. **Sustituir bus** permite seleccionar un bus del mismo grupo con motivo de 5 a 300 caracteres. El servidor vuelve a validar toda la propuesta y rechaza sustituciones conflictivas o con datos base desactualizados. Para mantener intactas las demás celdas, usar un bus de reserva fuera del orden inicial; no se hacen intercambios automáticos.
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

TypeScript backend, lint y compilación frontend completados. No se ejecutaron pruebas funcionales ni visuales por indicación del usuario. QA debe ejecutar T1 a T7 del Registro ACS: seis días del ejemplo, paradas sin escrituras, conflictos, sustitución válida/inválida, noche y solapamientos, versión y determinismo. La prueba de edición concurrente de un borrador compartido deberá realizarse con CC-07.

No hay autorización de QA ni cierre ACS implícitos. Reversión mediante PR que revierta los commits del cambio; al ser cálculo sin persistencia, no hay datos de programación que borrar. Mantener trazabilidad de dependencia entre ramas locales antes de abrir los PR hacia develop.
