# Categorías por cooperativa — CDCA-27 / issue #81

Instalar `database/init/rutaec_categorias_asiento.sql` después del esquema general con respaldo y ON_ERROR_STOP. Reaplicable. Conserva códigos NORMAL/VIP y códigos existentes de flota, viajes y tarifas. Otros códigos se nombran por su propio código; no se inventan condiciones históricas. Las filas antiguas mantienen snapshots NULL y sus documentos se conservan.

GET/POST `/api/flota/categorias`, PUT `/api/flota/categorias/:codigo`. Solo gerente de su cooperativa. Escrituras requieren Origin autorizado. POST genera CAT_0001 y siguientes con bloqueo de cooperativa. PUT requiere versión, nunca cambia el código y rechaza desactivar si cualquier asiento de flota lo utiliza (incluso inactivo). Sin borrado. Color hex, nombre 1..60, condiciones hasta 2000.

Los asientos nuevos de viaje fijan nombre/color/condiciones/versión mediante trigger; detalle_compra captura esos valores. No reconstruir historia a partir del catálogo actual. El formato visual de planos y documentos se integra en CDCA-28/29. Las tarifas de nuevas categorías las integra el responsable de frecuencias antes de publicarlas; esta entrega no inventa precios.

Reversión: deshabilitar pantalla/rutas y conservar tablas, códigos y snapshots si hubo uso. No borrar categorías referenciadas ni revertir una base con operaciones posteriores. QA Alan: aislamiento, dos editores, desactivación en uso y documentos antes/después.
