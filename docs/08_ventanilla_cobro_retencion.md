# Retención, cobro y descuento presencial de ventanilla (CC-18 · CDCA-51 · #90)

Responsable: integrante 4. Estado: implementado en la rama del cambio; pendiente de revisión de PR y de pruebas en base QA.

## CC-18 · Retención, cobro y descuento presencial

Decisión propuesta (a confirmar con el equipo antes de volverla obligatoria):

| Tema | Decisión |
|---|---|
| Cuándo se retiene el asiento | Al crear la reserva, tras elegir asientos y pasajeros. |
| Duración | 5 minutos, igual que la web. Está fijada en `rutaec.reservar_compra` y en la restricción `compras_check`; una duración propia de ventanilla requiere una migración coordinada por el líder. |
| Cuándo se cobra | Dentro de la retención: efectivo (`POST /api/ventas/efectivo`) o depósito/transferencia con comprobante (`POST /api/ventas/comprobante`). |
| Protección contra doble venta | Sin cambios: bloqueo por asiento/tramo (`bloquearOcupacionCompra`) y clave de idempotencia. |

Comportamientos que ya existían y se conservan:

- Efectivo confirmado emite boletos sin revisión web.
- Reintentar con la misma clave de idempotencia no registra otro cobro.
- La corrección de un comprobante adjunta un archivo al pago en `CORRECCION`; no crea otro pago.
- El descuento presencial exige política vigente, edad válida y documento original comprobado;
  el servidor calcula el monto.

## Pruebas

- Pendientes en base QA: reserva simultánea del mismo asiento, efectivo, comprobante con corrección,
  pago rechazado o tardío y descuento presencial.
