# Ventanilla con orden natural (CC-17 · CDCA-50 · #89)

Responsable: integrante 4. Estado: implementado en la rama del cambio; pendiente de revisión de PR y de pruebas en base QA.

## CC-17 · Ventanilla con orden natural

1. El oficinista abre **Ventanilla**. Se listan las salidas de su cooperativa con
   destino, fecha, asientos disponibles y **precio desde** (calculado por el servidor
   en `GET /api/ventas/salidas`, campo `precio_desde`). No se pide ningún dato del comprador.
2. Al pulsar **Elegir asientos** sin comprador registrado, aparece el formulario del
   comprador presencial (cédula, nombres, apellidos, correo opcional). No se crea cuenta.
3. Se continúa a la compra con el mismo flujo existente (`/comprar/...`).
4. Cada visita a Ventanilla empieza sin comprador: no se hereda el de una venta anterior.

El precio no se calcula en el navegador. Cuando el líder entregue la fórmula de tarifas
(CC-04), `precio_desde` debe leerse de ese cálculo central sin duplicarlo.

## Pruebas

La vigencia de `precio_desde` se evalúa en la fecha de salida del servicio en Ecuador continental, igual que la consulta de reservas, no en CURRENT_DATE. La prueba HTTP/PostgreSQL en gestion.integration.test.ts cubre salida futura con vigencia exacta en su fecha y rechazo al rol cliente, sin modificar snapshots publicados.

- Frontend: `node --test tests/*.test.mjs` en `frontend/` (contrato de ventanilla).
- Falta ejecutar, con base de datos de pruebas, la venta de ventanilla de punta a punta.
