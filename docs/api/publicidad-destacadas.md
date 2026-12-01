# Contrato de ejemplo — frecuencias destacadas (PUB-04 → PUB-02)

**Estado: propuesta para acordar con el Integrante 4 (PUB-04).** La portada (PUB-02) se prepara
contra este ejemplo y se conecta al servicio real cuando exista. Si PUB-04 cambia un nombre, se
ajusta solo `frontend/src/modules/publicidad/destacadas.reglas.js`.

## Petición

```http
GET /api/publicidad/destacadas
```

- Público: no requiere sesión.
- Sin parámetros. La portada no envía fecha: destacar una frecuencia no garantiza salida ni asiento
  para un día concreto.

## Respuesta 200

```json
{
  "data": {
    "destacadas": [
      {
        "frecuenciaId": "6f1c2a52-6b0e-4a43-9d1c-2f4b8c1d9e01",
        "codigo": "FR-07",
        "horaSalida": "07:30",
        "dias": [1, 2, 3, 4, 5],
        "origen": "Quito",
        "destino": "Riobamba",
        "cooperativa": {
          "id": "0b9e6d4a-1f2c-4c5e-8a7b-3d2e1f0a9b8c",
          "nombre": "Cooperativa Andina",
          "color": "#1b3f68",
          "logo": null
        }
      }
    ]
  }
}
```

| Campo | Tipo | Notas |
| --- | --- | --- |
| `frecuenciaId` | uuid | Identificador de la frecuencia del líder. Aparece **una sola vez**, aunque tenga muchas salidas. |
| `codigo` | texto | Código público de la frecuencia (`frecuencias.codigo`). |
| `horaSalida` | `HH:MM` | Hora local de salida desde el origen de la ruta. |
| `dias` | enteros 1–7 | Días de operación ISO (1 = lunes … 7 = domingo), como `dias_frecuencia.dia_iso`. |
| `origen`, `destino` | texto | Nombres de ciudad tal como los usa el buscador (`/buscar?origen=…&destino=…`). |
| `cooperativa` | objeto | Solo datos públicos: `id`, `nombre`, `color`, `logo` (URL o `null`). |

Lo que **no** se envía: precios (dependen de la fecha y del tramo), cupos, periodo, modalidad
LIMITADA/TODAS, datos del gerente ni nada de pagos.

## Reglas que cumple el servicio (PUB-04)

- Solo cooperativas activas, frecuencias activas y publicidad habilitada y vigente.
- Una frecuencia por elemento: no se repite por cada viaje o día.
- Desactivar la cooperativa, la frecuencia o la publicidad la quita de la respuesta.
- Orden: una regla sencilla acordada por el equipo (propuesta: nombre de la cooperativa y luego hora
  de salida). **No** se ordena por dinero pagado.
- Sin destacadas: `200` con `"destacadas": []`.

## Errores

`{ "error": "mensaje" }` con el código HTTP que corresponda (por ejemplo `503`). La portada muestra
un aviso y un botón "Reintentar" sin bloquear el buscador. Mientras la ruta no exista (`404`), la
portada la trata como "sin destacadas".
