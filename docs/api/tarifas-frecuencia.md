# CC-04 / CDCA-37: configuración central de tarifas

Issue [#116](https://github.com/Alan77-bot/rutaec-app/issues/116). Implementador Jostin; QA independiente prevista Dario Joel. Rama `feature/CDCA-37-tarifas-calculo`, dependiente de CC-01/02/03 locales. Incorpora develop `f48835a` (catálogo de Joel, PR #82) mediante merge `100a93f`, conservando ambas historias y las migraciones de CI.

## Uso

En **Rutas y frecuencias → desplegar horarios → Tarifas**, el gerente configura:

- Base USD del recorrido completo (hasta tres decimales).
- Factor explícito de cada tramo vendible: mayor que 0 y hasta 1, completo=1. No se calcula de los minutos.
- Incremento por categoría activa del catálogo de su cooperativa. No hay porcentajes comerciales predefinidos. 0 mantiene la base del tramo.
- Fuente o autorización de tarifas (3–200 caracteres).

La API usa `Decimal` con precisión 50 y `HALF_UP` a dos decimales al final de `base × factor × (1 + porcentaje/100)`. Ejemplos del plan, pendientes de prueba funcional: base 10, factor 1 e incremento 20 => 12,00; factor 0,5 => 6,00; base 10,005, factor 1, incremento 0 => 10,01. Los campos financieros se envían como decimales textuales y no se calcula dinero con float en navegador. El desglose mostrado se devuelve del servidor y corresponde a la última versión guardada, no a cambios aún sin guardar.

Límites técnicos: base positiva compatible con numeric(12,3), factor (0,1], incremento 0–1000%, entradas de factor/porcentaje hasta cuatro decimales. Importe final positivo compatible con numeric(12,2). Estos límites son controles de representación, no una tarifa o norma legal. Deben revisarse con los criterios monetarios en QA antes de integrar.

## API y consistencia

- `GET /api/horarios/tarifas/:frecuenciaId`: configuración propia, categorías activas, tramos y cálculos guardados.
- `PUT /api/horarios/tarifas/:frecuenciaId`: `{base, fuente_normativa, version, tramos:{"1-2":"0.5","1-3":"1"}, porcentajes:{"NORMAL":"0","CAT_0001":"20"}}`. La primera versión esperada es 0. Código de categoría de ejemplo: utilizar el catálogo real.

Solo gerente autenticado, cooperativa de sesión. Un editor con versión anterior recibe 409 y debe recargar; validaciones y guardado son transaccionales. No se aceptan categorías ajenas/inactivas. Se necesitan todos los factores de tramos vendibles y los porcentajes de las categorías que use el bus; si falta configuración, se omite/rechaza la nueva programación con explicación.

Programación manual y rotación dejan de pedir precios por cada asignación. Sus campos legados de precios/fuente no se usan para calcular ni publicar importes. La validación pura legada permanece por compatibilidad, pero las rutas activas de programación usan el contrato configurado.

Al publicar se bloquean frecuencia, configuración y categorías para usar una versión coherente durante la creación. Se guarda el importe y `calculo_snapshot` (base/factor/porcentaje, versión de configuración/categoría, moneda, fórmula y redondeo) por tarifa de viaje. Al reservar, un trigger copia ese desglose a `detalle_compra.tarifa_snapshot`; el detalle API lo expone. Reservas, ventanilla y pagos siguen consumiendo el precio persistido del viaje, no la configuración mutable. Los descuentos aprobados existentes se aplican después, por boleto, con su redondeo y política ya registrados. No se añade un segundo descuento. Cambiar configuración solo afecta viajes creados posteriormente, no viajes existentes ni compras retenidas/pagadas.

## Migración y reversión

Aplicar categorías `database/init/rutaec_categorias_asiento.sql` y después `database/init/rutaec_tarifas_frecuencia.sql`; regenerar Prisma. Compose monta ambos para bases nuevas y CI conserva los pasos de categorías/publicidad y añade la nueva migración. En bases existentes respaldar frecuencias, tarifas, detalles y planos antes de aplicar. El 02/12/2026 se creó un respaldo local en TEMP y se instalaron ambas migraciones en la base local, sin cargar configuración de precios. No se inventan configuraciones a partir de precios anteriores: cada frecuencia requiere configuración explícita del gerente. Histórico anterior conserva sus precios y snapshots nuevos NULL.

Revertir aplicación mediante PR coordinado conservando configuración y snapshots. No recalcular compras ni restaurar una base completa sobre ventas posteriores. Si el total cotizado y cobrado difiere, detener nuevas confirmaciones afectadas y registrar incidencia antes de continuar. La retirada de columnas/triggers requiere revisión específica de dependencias.

## Validación pendiente

Actualización 02/12/2026, PR #123: la suite `entrega-operativa.integration.test.ts` comprobó por API/SQL guardado de factores/categorías, redondeos 10,01 / 12,01 / 5,00, rechazo de versión anterior y cooperativa ajena, publicación con snapshots y conservación de tarifas publicadas después de modificar la configuración. Cinco casos integrados CDCA-36/37/40/42 pasaron en `rutaec_entrega_ci`, copia aislada. No reemplaza QA independiente ni todos los límites y flujos de descuento listados abajo.

Por petición del usuario no se agregaron ni ejecutaron suites funcionales de CC-04 en esta etapa. Tipos de backend, compilación y lint de frontend pasaron; permanece el aviso de tamaño del bundle. Esto no equivale a probar importes. Quedan pendientes casos del plan: cálculos y redondeo, límites, manipulación de precio, cooperativas ajenas, concurrencia, categorías personalizadas, reserva/ventanilla, descuento una sola vez y conservación de boletos pagados tras cambiar configuración. Adaptar fixtures que todavía programan enviando tarifas manuales: ese contrato cambió intencionalmente. CI remoto no ejecutado, QA independiente y cierre ACS pendientes.
