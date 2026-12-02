# Diagnóstico de correo de cualquier proveedor (CC-09)

Responsable: Integrante 2. Objetivo: que Gmail, Outlook/Hotmail y dominios
institucionales (.edu.ec) puedan registrarse, verificar, reenviar el código,
recuperar la contraseña y cambiar el correo.

## Qué se encontró

| Hallazgo | Efecto | Solución |
| --- | --- | --- |
| No existe ninguna lista de dominios permitidos. | El proveedor no era el problema de la validación. | Se mantiene así: no se agregó ninguna lista. |
| La expresión del correo estaba copiada en 9 lugares del backend y 4 del frontend. | Aceptaba direcciones mal escritas (`ana@uta..edu.ec`, `persona@gmail.com.`). | Regla única: `backend/src/modules/usuarios/correo.validacion.ts` y su copia `frontend/src/modules/usuarios/correo.validacion.js`. |
| Cada envío hacía `catch {}` y ocultaba el error SMTP. | No se podía saber si fallaba la clave de Gmail, la red o el servidor del destinatario. | Envío único `correo.envio.ts` que clasifica la causa y la registra en el servidor. |
| El usuario veía siempre "no se pudo enviar". | No sabía si debía revisar su dirección o solo reintentar. | 422 cuando el destino rechaza la dirección; 503 cuando falla el servicio. Nunca dice que el dominio está prohibido. |
| En una base nueva el catálogo `roles` está vacío. | El registro responde 500 para **cualquier** correo (falla la llave foránea del rol CLIENTE). | Lo completa `database/init/rutaec_rol_chofer.sql` (CC-10). Aplicarlo antes de probar el registro. |

## Causas que registra el servidor

Cada fallo deja una línea como esta (el correo va enmascarado; no se registran
códigos, enlaces ni credenciales):

```
[correo] motivo=verificacion destino=pe***@outlook.com causa=DESTINATARIO_RECHAZADO codigo=EENVELOPE respuesta=550 comando=RCPT TO
```

| Causa | Cuándo | Qué hacer |
| --- | --- | --- |
| `CONFIGURACION` | Gmail rechazó `SMTP_USER`/`SMTP_PASS` (EAUTH, 535) o faltan. | Revisar la contraseña de aplicación de Gmail en `backend/.env`. |
| `SERVICIO_NO_DISPONIBLE` | Sin conexión con el servidor (tiempo de espera, DNS, 421). | Revisar internet o reintentar. |
| `RECHAZO_TEMPORAL` | El servidor pidió reintentar (4xx). | Reintentar en unos minutos. |
| `DESTINATARIO_RECHAZADO` | El servidor rechazó la dirección (5xx, EENVELOPE). | Revisar que la dirección esté bien escrita. |

**Límite conocido:** con Gmail como remitente, muchos rechazos del servidor de
destino llegan después como "rebote" a la bandeja de la cuenta remitente, no como
error inmediato. Si la API responde bien pero el correo no llega, revisar esa
bandeja y la carpeta de correo no deseado del destinatario.

## Cómo reproducir con cuentas reales

Solo con cuentas propias o autorizadas. Desde `backend/`, con `SMTP_USER` y
`SMTP_PASS` en `backend/.env`:

```bash
npm run correo:probar -- tu-cuenta@gmail.com tu-cuenta@outlook.com tu-usuario@uta.edu.ec
```

El script usa el mismo envío que los correos de cuenta. Que diga "el servidor aceptó
el mensaje" **no** prueba la entrega: se da por probada solo cuando la persona
confirma que lo recibió (en la bandeja o en correo no deseado).

## Pruebas realizadas

| Prueba | Resultado |
| --- | --- |
| `correo.validacion.test.ts` (backend) | Gmail, Outlook, Hotmail, Yahoo y .edu.ec válidos; 20 direcciones mal escritas rechazadas; cada código SMTP en su causa. |
| `correo-validacion.test.mjs` (frontend) | La copia del frontend acepta y rechaza lo mismo. |
| Registro en la bandeja local de desarrollo | `estudiante@uta.edu.ec`, `persona@outlook.com`, `persona.dos@hotmail.com` y `otra@gmail.com` crearon su cuenta y recibieron el código. |
| Verificación completa en el navegador | La cuenta `.edu.ec` pidió un código nuevo y quedó verificada. |
| Entrega real con Gmail | Pendiente: la confirma el destinatario con el script de arriba. |

## Fuera de este cambio

Los correos de contacto de cooperativas, de soporte y del comprador en ventanilla
todavía usan su propia expresión (módulos de otros integrantes). Pueden pasar a
`correo.validacion.ts` cuando sus responsables lo decidan.
