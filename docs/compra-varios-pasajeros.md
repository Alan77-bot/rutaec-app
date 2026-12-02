# Compra de varios pasajeros (CC-12)

Responsable: Integrante 2. No modifica la base de datos.

## Qué cambió

| Antes | Ahora |
| --- | --- |
| Para cambiar la cantidad había que volver a buscar; la URL aceptaba cualquier número (`n=50`). | Selector **Pasajeros − / +** en el paso de asientos, entre 1 y 10 (el mismo límite del servidor). Al bajar la cantidad se conservan los primeros asientos y se avisa. |
| Al ir de "Pasajeros" a "Asientos" y volver, se perdían los datos escritos. | Se conservan por asiento; solo los asientos nuevos empiezan vacíos. |
| La confirmación no tenía "Atrás" y al rehacerla se perdía la fecha de nacimiento. | Botón **Atrás**; la fecha de nacimiento y el descuento se conservan. Nombres y documento se toman del paso anterior por si se corrigieron. |
| El servidor no comparaba la cantidad con los pasajeros. | `POST /api/reservas/compras` recibe `cantidad` y responde 400 si no coincide con los pasajeros enviados. |
| Un solo mensaje para asiento o pasajero repetido. | Mensajes separados: "Elegiste el mismo asiento para dos pasajeros" y "Dos pasajeros tienen el mismo documento". |

Las reglas puras están en `frontend/src/modules/reservas/compra.pasajeros.js`.

**Integración pendiente:** las categorías de asiento por cooperativa (Integrante 3) y el
precio calculado (líder) se muestran tal como los entrega hoy la API de disponibilidad;
cuando cambien, este flujo los usa sin duplicar fórmulas (el precio siempre lo calcula el servidor).

## Volver no duplica la reserva

- Al reservar, la pantalla de pago **reemplaza** a la de compra en el historial: "atrás" lleva a los resultados, no al formulario enviado.
- Los asientos reservados quedan retenidos: si se abre de nuevo el viaje aparecen ocupados y no se pueden reservar otra vez.
- Un doble clic o un reintento de red usan la misma clave de idempotencia y devuelven la misma reserva.

## Pruebas

```bash
cd backend && npm test          # gestion.validacion.test.ts
cd frontend && node --test tests/compra-varios-pasajeros.test.mjs
```

| Caso (probado en el navegador con una base temporal) | Resultado |
| --- | --- |
| Elegir 2 asientos y bajar a 1 pasajero | Queda 1 asiento, aviso "Quitamos 1 asiento…" y la URL cambia a `n=1`. |
| Subir otra vez a 2 y elegir otro asiento | "Elegiste 2 de 2 asientos". |
| Escribir 2 pasajeros, ir al pago, volver Atrás | Nombres, documentos y correos siguen escritos. |
| Escribir fechas de nacimiento, volver y regresar al pago | Las fechas se conservan. |
| Reservar | Una sola reserva `RESERVADA` con 2 pasajeros (1A y 1B). |
| Atrás del navegador y abrir el mismo viaje | 1A y 1B aparecen ocupados: no se puede duplicar. |
| Servidor: `cantidad` distinta, mismo asiento, mismo documento, 0 u 11 pasajeros | 400 con el mensaje correspondiente. |
