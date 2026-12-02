# Búsqueda e identidad entre sesiones (CC-11)

Responsable: Integrante 2. No modifica la base de datos.

## Búsqueda

| Antes | Ahora |
| --- | --- |
| Arriba de la portada y de los resultados aparecía "¿Con quién quieres viajar?" como primer paso. | La búsqueda empieza por origen, destino, fecha y pasajeros. |
| La cooperativa era una sección aparte. | Es un campo **opcional** del buscador ("Todas (opcional)") y un filtro más en los resultados. |
| — | Por defecto se comparan todas las cooperativas; volver a "Todas" quita el filtro. |

Componente: `frontend/src/components/FiltroCooperativa.jsx` (reemplaza a `SelectorCooperativa.jsx`).

## Identidad entre sesiones

Datos del navegador que pertenecen a una cuenta (`frontend/src/data/identidad.js`):

| Clave en `sessionStorage` | Qué guarda | Por qué se borra |
| --- | --- | --- |
| `rutaec:comprador-presencial` | Cédula y nombres del comprador registrado en ventanilla | Datos personales de un tercero |
| `rutaec:comprador-ventanilla` | Comprador elegido por el oficinista | Dato privado de la venta |
| `rutaec:cooperativa-publica` | Cooperativa elegida | Selección heredada de otra cuenta |

Cuándo se borran:

- Al **salir** con el botón "Salir".
- Cuando la **sesión vence** o cambia en el servidor.
- Al **entrar con otra cuenta**.

Un visitante sin sesión que recarga la página **conserva** su filtro público: solo se
limpia cuando había una cuenta antes.

Además, el login ya no lleva al cliente a la página guardada de la cuenta anterior:
antes, si un oficinista salía desde `/oficinista` y después entraba un cliente, el
cliente terminaba en "Acceso denegado". Ahora solo se vuelve a páginas de cliente
(`destinoTrasIngresar` en `frontend/src/data/acceso.js`); cualquier otra va al inicio del rol.

## Pruebas

```bash
cd frontend && node --test tests/identidad-sesion.test.mjs
```

| Caso (probado en el navegador) | Resultado |
| --- | --- |
| Portada | Buscador con Origen, Destino, Fecha, Pasajeros y Cooperativa (opcional); sin el selector previo. |
| Resultados Ambato → Quito | 2 viajes de 2 cooperativas; con "Santa Prueba" 1 viaje; con "Todas" vuelven los 2. |
| Oficinista registra un comprador presencial | Se guarda `rutaec:comprador-presencial` con la cédula. |
| El oficinista pulsa "Salir" | La clave se borra. |
| Entra un cliente después | Llega a `/` (antes: "Acceso denegado"), sin datos guardados y con la marca de la plataforma. |
