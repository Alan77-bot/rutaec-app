# Frecuencias destacadas en la portada (PUB-02)

Responsable: Integrante 2 (CDCA-48). No modifica la base de datos. Consume el servicio público de
PUB-04 (Integrante 4, CDCA-53, PR #98): `GET /api/publicidad/frecuencias-destacadas`, con la respuesta
`{ datos: [...], generadoEn }` descrita en `docs/api/publicidad.md`.

| Campo de PUB-04 | Uso en la portada |
| --- | --- |
| `frecuenciaId`, `codigo`, `horaSalida` | Una tarjeta por frecuencia, con su código y hora. |
| `origen`, `destino` | Recorrido de la tarjeta y del enlace a `/buscar`. |
| `diasOperacion` | "Lun a Vie", "Sáb y Dom"… y la fecha del enlace. |
| `cooperativa` (`id`, `nombre`, `logo`) | Logo o inicial; el color se toma de las cooperativas que ya carga la portada. |
| `etiqueta` | Se muestra tal cual ("Publicidad"). |

## Qué se ve

Una sección **"Frecuencias patrocinadas"** debajo de los destinos de la portada, separada de los
resultados normales. Cada tarjeta muestra:

- cooperativa (logo o inicial, con su color) y el código de la frecuencia;
- origen → destino, hora de salida y días en que opera;
- la etiqueta que envía el servicio (**Publicidad**) y el texto "no es un ranking";
- el botón **"Ver salidas del …"** que abre la búsqueda de ese recorrido.

| Situación | Qué muestra |
| --- | --- |
| Cargando | Tres tarjetas de espera; el buscador ya se puede usar. |
| Sin publicidad (`datos: []`, o la ruta aún no existe: 404) | "Por ahora ninguna cooperativa tiene frecuencias patrocinadas…" |
| El servicio falla | "No pudimos cargar… La búsqueda funciona con normalidad." y **Reintentar**. |
| Celular | Una fila que se desliza con el dedo, sin mover la página de lado. |

## Reglas

Están en `frontend/src/modules/publicidad/destacadas.reglas.js` (sin React, con pruebas):

- Una tarjeta por frecuencia; se descartan elementos incompletos o con origen igual al destino.
- Se respeta el orden que entrega el servidor: el frontend no reordena por pago ni por popularidad.
- **Fecha del enlace:** la elegida en el buscador si ese día opera; si no, el siguiente día en que
  opera, con el aviso "No sale el …; te mostramos el próximo día que opera". Nunca una fecha pasada.
- El enlace lleva origen, destino, fecha y pasajeros a `/buscar`. No filtra por cooperativa, para que
  el cliente compare todas las salidas. Destacar no garantiza asiento ni salida.

## Pendiente de integración

- Se ajustó al contrato real de PUB-04 (PR #98). Si cambia un nombre, se ajusta solo
  `normalizarDestacadas`. Mientras PUB-03 no esté aplicado en la base, PUB-04 responde 503 y la
  portada muestra el aviso con Reintentar.
- Pruebas de publicidad con el equipo cuando existan PUB-01, PUB-03 y PUB-04: cupos 0, 3 y 5,
  modalidad TODAS, vigencia, desactivación y dos cooperativas.

## Pruebas

```bash
cd frontend && node --test tests/destacadas-portada.test.mjs
```

| Caso (navegador, base temporal y servicio simulado con la respuesta de PUB-04) | Resultado |
| --- | --- |
| Tres destacadas de dos cooperativas | Tres tarjetas con el color de su cooperativa y la etiqueta Publicidad. |
| Frecuencia que solo opera sábado y domingo, con fecha miércoles | Aviso y enlace al sábado siguiente. |
| Cambiar fecha a viernes y pasajeros a 2 | Los enlaces pasan a `fecha=2026-12-04&n=2`. |
| Clic en "Ver salidas" | `/buscar?origen=Ambato&destino=Quito…` con las salidas de **todas** las cooperativas. |
| Servicio vacío o 404 | Mensaje "Por ahora ninguna cooperativa…". |
| Servicio con error 503 | Aviso y Reintentar; el botón Buscar sigue activo. Al reintentar con el servicio arriba aparecen las tarjetas. |
| Celular 375 px | La página no se desplaza de lado; las tarjetas sí. |
