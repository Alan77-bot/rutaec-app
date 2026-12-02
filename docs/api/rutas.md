# Catálogo y creación de rutas

Las ciudades y terminales pertenecen al catálogo de la base. El gerente no las crea desde el formulario de rutas.

`database/init/rutaec_catalogo.sql` carga ocho ciudades de Ecuador. Las terminales se registran con datos verificados desde Administración; este script no crea terminales ni operaciones de prueba. La carga es transaccional e idempotente y no cambia registros existentes.

Docker Compose aplica el catálogo al inicializar una base nueva. Para bases existentes se debe ejecutar el SQL una vez, sin eliminar el volumen. La base local ya recibió esta carga.

El gerente entra a **Mi panel → Rutas y frecuencias → Nuevo recorrido y frecuencia**. El formulario compartido reúne recorrido, paradas, resolución, salida y días. Se puede crear un recorrido o reutilizar uno existente. La primera parada tiene cero minutos, los tiempos siguientes son acumulados y deben aumentar, no se repiten terminales y el origen y destino deben estar en ciudades distintas. La llegada es calculada; por ejemplo, 23:30 con 120 minutos muestra 01:30 (+1 día).

La API de creación y modificación solo permite el rol `cooperativa` (gerente). Al crear toma `cooperativa_id` de la sesión, no del formulario. Al modificar comprueba que la ruta pertenezca a esa misma cooperativa. El listado del gerente se filtra en la consulta de base de datos; el administrador puede consultar el conjunto de rutas, pero no crearlas ni modificarlas. Clientes y oficinistas utilizan los viajes publicados, no esta gestión.

Guardar el recorrido y la frecuencia no publica viajes ni habilita ventas. La programación continúa en Hoja de ruta. Las URL antiguas `/rutas`, `/frecuencias` y `?seccion=frec` del gerente acceden a la gestión unificada.

## Servicio compuesto CC-01 / CDCA-34

| Endpoint | Uso | Acceso |
|---|---|---|
| `GET /api/rutas/servicios` | Frecuencias filtradas en servidor por la cooperativa de la sesión | Gerente |
| `POST /api/rutas/servicios` | Crear recorrido y frecuencia juntos o añadir frecuencia a un recorrido existente | Gerente |
| `PUT /api/rutas/servicios/:frecuenciaId` | Editar recorrido y frecuencia conjuntamente | Gerente propietario |

Cuerpo de POST y PUT:

```json
{
  "ruta_id": "UUID de un recorrido existente; omitir para crear uno nuevo",
  "ruta": {
    "nombre": "Ambato – Latacunga",
    "paradas": [
      { "terminal_id": "UUID de terminal de origen", "minutos_desde_origen": 0 },
      { "terminal_id": "UUID de terminal de destino", "minutos_desde_origen": 120 }
    ]
  },
  "frecuencia": {
    "resolucion_id": "UUID de resolución vigente de la cooperativa",
    "hora_salida": "23:30",
    "dias": [1, 2, 3, 4, 5]
  }
}
```

Respuesta: `201` en alta o `200` en edición, con `datos: {ruta_id, frecuencia_id}`. Los UUID del ejemplo son descripciones: sustituirlos por identificadores reales del catálogo. Con CDCA-35 el código se asigna en PostgreSQL al guardar; no se acepta su elección manual ni se cambia al editar. Aplicar la migración documentada en [CC-02](../pruebas/CDCA-35-codigo-frecuencia.md).

Todas las escrituras usan una transacción serializable: recorrido, paradas, frecuencia y días se confirman juntos. Una resolución inválida, un código duplicado o un fallo al escribir días aborta el conjunto. La cooperativa se obtiene de la sesión; los identificadores de otras cooperativas se rechazan. Los permisos de embarque/desembarque de las paradas existentes se conservan.

Cuando un recorrido tiene frecuencias, se permite editar su nombre y el horario, pero cambiar sus paradas responde `409` y exige crear otro recorrido. El PUT tampoco permite sustituir la ruta de una frecuencia existente: conserva sus referencias a viajes y tarifas. No se borran ni renumeran paradas utilizadas. Una colisión concurrente devuelve `409` para recargar y reintentar.

Los endpoints individuales anteriores siguen disponibles por compatibilidad. No se modificó el esquema ni se requiere migración. Pruebas y recorrido manual: [CDCA-34](../pruebas/CDCA-34-rutas-frecuencias.md).

## Eliminación de registros sin uso

Ampliación solicitada por Jostin durante la revisión visual del 02/12/2026: `DELETE /api/rutas/servicios/:frecuenciaId` elimina una frecuencia únicamente si no tiene viajes ni otras referencias; `DELETE /api/rutas/:rutaId` elimina una ruta únicamente sin frecuencias ni otras referencias. Solo gerente de la cooperativa propietaria; requiere confirmación en la interfaz. Los días y paradas auxiliares se eliminan en la misma transacción. Una referencia existente o concurrente impide el borrado (`409`); el usuario debe desactivar. No se borra en cascada ningún viaje, reserva, boleto ni registro histórico. Los datos existentes no se limpian automáticamente. Esta ampliación deberá constar en la revisión de alcance del PR y ACS antes de integrar.
