# CDCA-30 / CH-03 — Personal asignado al bus

Solicitud [CDCA-30](https://yostinpenaloza18052.atlassian.net/servicedesk/customer/portal/2/CDCA-30). Issue [#77](https://github.com/Alan77-bot/rutaec-app/issues/77). Migración independiente `database/init/rutaec_personal_bus.sql`, después del esquema general, sin planos, categorías ni publicidad.

## Personal: contrato CH-03 para el líder

| Método y ruta | Función |
|---|---|
| `GET /api/flota/personal-disponible` | Personas activas, verificadas y miembros CHOFER/AYUDANTE de la cooperativa, incluyendo su bus actual para indicar indisponibilidad |
| `GET /api/flota/buses/:busId/personal` | Asignaciones e historial, con `usuario_id`, `puesto`, `asignado_en`, `retirado_en` y `habilitado` |
| `POST /api/flota/buses/:busId/personal` | Asociar `{ usuarioId }`; repetir para el mismo bus devuelve la asociación existente |
| `POST /api/flota/buses/:busId/personal/:asignacionId/retirar` | Retirar conservando fecha y actor |

Son rutas del gerente de su cooperativa; no dar al chofer acceso a todo el catálogo de personal. Para el servicio de programación del líder, consultar asociaciones activas del bus propio, unidas a usuarios y membresías activas/verificadas. Revalidarlas al confirmar el viaje y guardar la asignación efectiva personal-viaje con historial. No tomar una asociación general al bus como autorización para consultar o escanear todos sus viajes pasados. Una persona no puede tener dos asociaciones generales activas con buses distintos.

Crear la cuenta, verificarla y entregar sesión/panel corresponde al integrante 2. Asignación efectiva al viaje corresponde al líder; escáner y abordaje, al integrante 4. Esta entrega prepara las asociaciones y sus datos, no implementa esos permisos ajenos.


## Vigencia y concurrencia

La asociación general usa el intervalo [asignado_en, retirado_en), abierto mientras retirado_en sea NULL. Retirar registra actor y fecha del servidor; no borra la cuenta. Usuario/membresía desactivados o rol cambiado no son elegibles para asignar nuevos viajes aunque se conserve su relación histórica.

Alta bloquea el bus y la persona/membresía; el índice único parcial por usuario impide relaciones generales simultáneas en buses distintos. La repetición al mismo bus devuelve la asociación existente. Retiro bloquea el bus antes de cerrar la relación, coordinándose con el guardado integral de CDCA-29. Los intervalos no tienen fecha final prevista: un relevo cierra el anterior y crea el nuevo.

La revocación del permiso efectivo para un viaje es responsabilidad del líder/integrante 2: revalidar cuenta, membresía, cooperativa y asociación personal-viaje en cada petición; un reemplazo no obtiene viajes históricos de quien salió. No utilizar solamente personal_bus_asignaciones para autorizar el escáner.

## Componente para CDCA-29

`SelectorPersonalBus` y `personal-bus.css` proporcionan dos listas por rol con búsqueda, altura limitada y seleccionados visibles. El asistente de CDCA-29 integra el componente; esta rama no añade otro menú de personal ni una segunda pantalla de registro. La carga del historial debe precargar IDs no retirados; desmarcar o × cambia el borrador y el guardado integral confirma las retiradas.

## Despliegue y reversión

Aplicar SQL con respaldo y ON_ERROR_STOP, regenerar Prisma y reconstruir backend. No borrar volúmenes. Si ya hay asignaciones consumidas conservar tablas, roles e historial; retirar administrativamente o volver a una API compatible. No restaurar un respaldo antiguo sobre operaciones nuevas sin validación del responsable.

## Verificación

Prisma Client 7.10.0 generado y TypeScript de backend sin errores. La migración independiente se aplicó y reaplicó sobre una base nueva de PostgreSQL 17 sin categorías/planos/publicidad. Seis pruebas API/SQL pasaron: consulta elegible, alta de ambos puestos/idempotencia, rechazo de personal ajeno/inactivo/sin verificar/rol incompatible, simultaneidad, retiro de cuenta inactiva con actor y traslado conservando cuenta/historial.

Para reproducir: base local cuyo nombre termine en `_personal_pruebas`, esquema general y `rutaec_personal_bus.sql`, DATABASE_URL hacia ella y RUTAEC_TEST_PERSONAL=1. Desde backend ejecutar:

```text
node --import tsx --test src/modules/buses/personal.integration.test.ts
```

La suite crea y retira fixtures sintéticos; no utiliza la base compartida. Las pruebas de la pantalla integral (CDCA-29), cuentas/panel de chofer y permisos efectivos por viaje de otros integrantes permanecen pendientes de integración y QA.
