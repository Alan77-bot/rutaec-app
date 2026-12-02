# CC-02 / CDCA-35: código de frecuencia automático

Solicitud: CDCA-35. Issue GitHub: #114. Implementador: Jostin Peñaloza; QA prevista: Dario Joel.
Rama `feature/CDCA-35-codigo-frecuencia`, dependiente de la rama propia CC-01 `feature/CDCA-34-rutas-frecuencias`. Integrar/revisar CC-01 primero; el PR de CC-02 debe mostrar únicamente los commits de CC-02 frente a esa base o a develop cuando CC-01 esté integrado. No implica integración ni autorización para push directo a main.

## Comportamiento

Las nuevas frecuencias reciben `FRE-000001`, `FRE-000002`, etc., desde una secuencia global de PostgreSQL sin ciclo. No depende del origen, destino ni hora: este es el formato del plan aprobado. El UUID sigue siendo la identidad interna. El número puede tener más de seis cifras sin truncarse; los huecos por rollback y eliminación no se reutilizan.

El formulario muestra «Automático al guardar» y luego el código persistido. Las APIs individuales y compuesta ignoran cualquier código enviado para nuevas altas; en una edición conservan el almacenado. La BD también rechaza cambiarlo mediante un trigger. Ningún código histórico se renumera.

## Migración

Aplicar `database/init/rutaec_codigos_frecuencia.sql` una vez sobre bases existentes y ejecutar `npx prisma generate` al cambiar de rama. Compose incluye el archivo para bases nuevas; el CI lo ejecuta antes de la suite completa. No borrar volúmenes.

El SQL es transaccional e idempotente, bloquea brevemente escrituras de frecuencias, crea secuencia/default/trigger y un índice único global para el espacio `FRE-` seguido de seis o más dígitos. Los códigos legados ajenos a ese formato conservan su unicidad anterior por cooperativa. Si existen códigos FRE duplicados o números fuera del rango bigint, la migración falla y debe revisarse el dato sin renumerar históricos automáticamente. La reaplicación nunca reduce el contador.

Antes de aplicar: respaldo local de frecuencias/días y, si ya existe, del valor de la secuencia; inventario de códigos. Después: comparar códigos previos por UUID, confirmar que no cambiaron. Reversión: PR de aplicación; conservar secuencia e identificadores ya emitidos y no bajar el contador. No quitar el default mientras la aplicación nueva esté en uso.

## Pruebas

Ejecutar en una base local aislada terminada en `_ci` o `_cdca34_pruebas`, con esquema, catálogo y migración de códigos. Usar `RUTAEC_TEST_DB=1` y `node --import tsx --test src/modules/rutas/servicio-operativo.integration.test.ts` desde backend.

Resultados propios del 02/12/2026: 6 casos reales pasaron (alta/edición y paradas; rollback por resolución ajena; código no imponible e inmutable; dos altas concurrentes sin duplicados; contador no reutilizado tras rollback; eliminación sin uso y denegación de ruta asociada/cooperativa ajena). Migración aplicada y reaplicada en la base aislada sin errores. La suite de formulario pasó 7 pruebas, y las pruebas unitarias del servicio 11. Suite completa backend: 176 correctas, 15 omitidas según condiciones de integración; frontend: 28 correctas. Tipos, lint y compilación correctos. La migración se aplicó también a la base local tras respaldo en TEMP de frecuencias/días: una huella SHA-256 de los pares UUID/código antes y después fue idéntica. Docker quedó reconstruido y el diseño agrupado se verificó visualmente en el navegador. QA independiente, PR, integración y cierre ACS pendientes.

## Prueba visual

1. Abrir Rutas y frecuencias y pulsar Nueva ruta y frecuencia.
2. Verificar que el código dice Automático al guardar y no se puede escribir.
3. Completar recorrido, resolución, salida y días; guardar.
4. Expandir Ver recorrido y horarios: debe aparecer un código FRE.
5. Editar la hora, guardar y recargar: debe conservar el código.
6. Probar búsqueda, filtros y Limpiar filtros; verificar que la misma ruta reúne todos sus horarios.
7. Para borrar, usar exclusivamente un registro de prueba sin uso: Eliminar frecuencia abre confirmación; Cancelar no borra; Confirmar elimina solo la frecuencia. Una ruta con frecuencias no ofrece eliminación. Un registro con referencias responde 409 y debe desactivarse.
