# AD-N02 — Valoraciones de viajes realizados

Solicitud CDCA-32 (Implementing), issue #87. Cambio NORMAL autorizado por el flujo de control del equipo. QA independiente: Alan Peñalosa.

## Reglas

Una valoración por boleto, de 1 a 5, comentario opcional hasta 1000 caracteres. Solo la cuenta compradora con sesión de cliente puede escribirla. El servidor comprueba boleto EMITIDO, compra CONFIRMADA, detalle CONFIRMADO, viaje no CANCELADO y llegada final de la agenda ya ocurrida. No depende de que el chofer marque manualmente finalizado el viaje y no inventa un estado nuevo para ello. No permite valorar boletos de otra cuenta ni usar la fecha enviada por el navegador como prueba de llegada.

El comprador puede editar su valoración mientras el boleto siga cumpliendo esas condiciones, usando la versión actual. No se pueden cambiar boleto, comprador, cooperativa o viaje. La restricción única, versiones y bloqueos evitan duplicados y sobrescrituras. La base también valida la elegibilidad; las modificaciones de moderación conservan la asociación histórica.

Si una compra/boleto se anula o el viaje se cancela después, su valoración se conserva pero deja de contarse públicamente. Ocultar tampoco cambia puntuación ni comentario; una edición del autor no vuelve a publicar una valoración oculta.

## Pantallas

- **Cliente → Mis viajes → abrir boleto:** sección Tu experiencia del viaje. Informa si debe esperar a la llegada o si su boleto ya no permite valorar. Permite guardar y editar su puntuación/comentario.
- **Resultados de búsqueda → Ver bus/detalle:** opiniones de la cooperativa y promedio. Muestra hasta doce opiniones recientes sin nombre completo, correo, documento ni ID del comprador.
- **Administrador/gerente → Opiniones de viajes:** lista paginada; filtra no ocultas/ocultas, oculta o vuelve a mostrar registrando un motivo de 3 a 500 caracteres. El gerente solo accede a su cooperativa; administración puede consultar todas. No edita comentarios ajenos.

## API

| Ruta | Permiso / función |
|---|---|
| `GET /api/valoraciones/boletos/:id` | Cliente comprador; devuelve valoración propia, puedeValorar, motivo y llegada |
| `PUT /api/valoraciones/boletos/:id` | Cliente comprador; `{ puntuacion, comentario, version }`; versión cero para crear |
| `GET /api/valoraciones/cooperativas/:id` | Público; promedio, total y últimas doce opiniones válidas/no ocultas |
| `GET /api/valoraciones/gestion?pagina=1&estado=todas` | Administrador o gerente; veinte filas por página y hayMas |
| `PATCH /api/valoraciones/gestion/:id` | Moderación de su ámbito; `{ oculta, motivo, version }` |

Para administración, `cooperativaId` en la lista limita el ámbito; para gerente siempre se obtiene de la sesión. Los filtros admitidos son todas/visibles/ocultas. No se añade una ruta pública de búsqueda por boleto ni comprador. Las escrituras exigen origen permitido y autenticación.

## Persistencia

Migración `rutaec_valoraciones.sql`: `valoraciones_viaje`, `valoraciones_historial` y vista `v_valoraciones_publicas`. Los registros mantienen FK al boleto, comprador, cooperativa y viaje; el historial guarda valores anteriores/nuevos y actor de cada cambio. No hay borrado físico desde la API.

Las consultas y escrituras nuevas utilizan SQL parametrizado. No modifican tablas de pagos, precios, descuentos, reservas ni emisión de boletos. El componente de valoración se incorpora al boleto existente sin cambiar el QR o su descarga.

## Comprobación pendiente

Con boleto válido de un viaje terminado: crear, recargar, editar y moderar. Comprobar promedio y retiro del resumen al ocultar o anular. Intentar viaje futuro, comprador ajeno, boleto anulado, puntuaciones fuera de rango y versión antigua. Repetir creación simultánea para confirmar una sola valoración, e intentar moderar desde otra cooperativa. Estas comprobaciones no se han ejecutado durante esta implementación.

## Privacidad, promedio y reversión

La API rechaza patrones evidentes de correo, teléfono o documento en el comentario. El resultado público también sustituye textos antiguos que coincidan, sin alterar el original ni su puntuación. Este control básico no detecta todos los datos en texto libre: aviso al autor y moderación con retirada siguen siendo necesarios. El texto se renderiza escapado por React; no se envían identificadores de comprador al público. Errores inesperados registran solo código, sin consultas, valores ni texto del comentario. No existe anonimato absoluto de contenido libre.

Promedio = redondeo a un decimal de todas las valoraciones elegibles y no ocultas. Total cero devuelve promedio null. El límite de 12 solo afecta a la lista reciente. Edición sin plazo artificial mientras el boleto siga habilitado; se valida tiempo del servidor. El moderador justifica ocultar/mostrar sin editar contenido ajeno; historial conserva actor y versiones. Edición del autor no deshace la ocultación.

Instalar SQL transaccional y reaplicable después del esquema general; no requiere publicidad ni flota. Reversión: deshabilitar pantallas y rutas conservando tablas e historial cuando haya uso. No borrar opiniones ni restaurar una base anterior sobre nuevas operaciones. La aceptación visual y el flujo completo de QA quedan a cargo de Alan, registrar resultados reales en Jira.

## Verificaciones de esta entrega

Prisma generado, TypeScript y build frontend correctos. Tres pruebas de filtro de comentario y seis de API/SQL pasadas en PostgreSQL 17 aislado. La suite `valoraciones.integration.test.ts` exige DATABASE_URL localhost terminada en `_valoraciones_pruebas`, RUTAEC_TEST_VALORACIONES=1 y una base fresca con esquema general, rutaec_valoraciones.sql y database/scripts/datos_prueba_viajes.sql. Crea relaciones confirmadas sintéticas para probar el permiso de valoración; no certifica el proceso de pagos. Conserva datos e historial QA, revoca las sesiones al terminar y no envía correos. Usar una base fresca en cada ejecución de aceptación; no ejecutar sobre la base del equipo.

Se comprobó llegada futura frente a viaje cerrado, 14 opiniones con promedio 4.7 y lista de 12, escritura duplicada, edición simultánea, privacidad, comprador ajeno, moderación de otra cooperativa, ocultación persistente y anulación. Las comprobaciones manuales mencionadas arriba siguen pendientes de QA; no se declaran aprobadas.
