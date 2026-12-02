# Frecuencias destacadas (PUB-04)

Servicio público de lectura para la portada del cliente (PUB-02). Es la parte del integrante 4
de la publicidad solicitada por el profesor el 30/11/2026. La publicidad se asigna a **frecuencias**,
no a salidas sueltas. El pago ocurre fuera de RutaEC: este servicio no calcula precios ni gestiona cobros.

Estado: **implementado contra el contrato real de PUB-03** (CDCA-31, integrante 3, `docs/api/publicidad-cupos.md`).
Lee la vista `rutaec.v_publicidad_frecuencias`. Mientras esa migración no esté aplicada en la base, responde 503.
La selección del gerente (PUB-01, líder) y la portada (PUB-02, integrante 2) son de otras personas.

## Endpoint

`GET /api/publicidad/frecuencias-destacadas` · sin sesión · límite de 120 solicitudes por minuto por IP ·
`Cache-Control: public, max-age=60`.

Ejemplo de respuesta (para el integrante 2):

```json
{
  "datos": [
    {
      "frecuenciaId": "0b5e6a3e-2f0f-4c27-9d0f-6c4d1f0a1e11",
      "codigo": "FR-0001",
      "cooperativa": {
        "id": "7c1f1d52-0c3e-4a58-8d57-3a6d0b9f2a10",
        "nombre": "Cooperativa Ejemplo",
        "logo": "/api/cooperativas/7c1f1d52-0c3e-4a58-8d57-3a6d0b9f2a10/personalizacion/imagenes/3f0f0a6e-61b9-4c1a-9a53-0d0b8f5b9c01"
      },
      "ruta": "Quito - Ambato",
      "origen": "Quito",
      "destino": "Ambato",
      "horaSalida": "08:00",
      "diasOperacion": [1, 2, 3, 4, 5],
      "etiqueta": "Publicidad"
    }
  ],
  "generadoEn": "2026-12-01T15:00:00.000Z"
}
```

Sin publicidad vigente: `{ "datos": [], "generadoEn": "..." }` con estado 200.
Fallo del servicio: `503 { "error": "No se pudo cargar la publicidad. La búsqueda de viajes sigue disponible." }`;
la portada debe seguir usable y mostrar la búsqueda normal.

Notas para la portada:

- Una frecuencia aparece una sola vez, sin multiplicarse por sus días ni por sus salidas.
- `diasOperacion` usa ISO (1 = lunes … 7 = domingo). No garantiza asiento ni salida en una fecha concreta:
  el enlace debe llevar a la búsqueda `origen` → `destino` y pedir la fecha.
- `etiqueta` siempre es `"Publicidad"`. No es un ranking de popularidad.
- Orden: cooperativa y hora de salida. No depende de lo pagado.
- Solo se devuelven datos públicos: no hay correos, teléfonos, documentos ni identificadores de usuarios.

## Qué se considera destacada

La decisión la toma la vista `v_publicidad_frecuencias` de PUB-03; este servicio no repite sus reglas de cupo:

1. La cooperativa está activa y su publicidad está **habilitada** y **vigente hoy** (fechas inclusivas, `America/Guayaquil`).
2. La frecuencia está activa y pertenece a esa cooperativa. Este servicio exige además que su ruta esté activa.
3. Está seleccionada por el gerente (modalidad `LIMITADA`) o la cooperativa tiene modalidad `TODAS`, que incluye
   automáticamente las frecuencias nuevas.
4. El cupo no se recorta aquí: los triggers de PUB-03 impiden guardar más selecciones que el cupo y rechazan reducirlo
   por debajo de las selecciones existentes.

Desactivar la cooperativa, la frecuencia, la ruta o la publicidad la retira de inmediato (con la caché de 60 s).
Un permiso vencido o deshabilitado deja de mostrarse, pero PUB-03 conserva selecciones e historial.

Reglas de PUB-03 que este servicio acepta tal como están: cupo cero no destaca nada, `TODAS` incluye frecuencias futuras
y el pago de publicidad ocurre fuera de RutaEC.

## Dependencia

Requiere aplicar `database/init/rutaec_publicidad.sql` (PUB-03). Este cambio **no agrega ninguna migración**.
Si el contrato de la vista cambia, solo debe modificarse la consulta de `backend/src/modules/publicidad/destacadas.routes.ts`.

## Pruebas

- Unitarias (`destacadas.test.ts`): frecuencia sin duplicar, orden por cooperativa y hora, varias cooperativas y datos públicos.
- Consulta SQL: se ejecuta contra una base aislada con `rutaec_schema.sql` y `rutaec_publicidad.sql` aplicados (ver el PR).
- Regresión de integración (02/12/2026): el router público se monta antes del privado.
  En PostgreSQL temporal, 14 pruebas pasaron (5 unitarias y 9 API/SQL). La petición real
  sin sesión devuelve 200; la gestión conserva 401. Se verificaron dos cooperativas
  sintéticas, tres seleccionadas frente a TODAS, ausencia de duplicados y retirada por
  frecuencia, cooperativa o ruta inactivas. No acredita QA visual ni datos productivos.
- **Pendientes** (necesitan PUB-03 integrado y una base QA): desactivar cooperativa/frecuencia/publicidad, permiso vencido,
  dos cooperativas con datos reales, y que la portada reciba lo mismo que seleccionó el gerente.
