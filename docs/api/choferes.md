# Cuentas y permisos del chofer (CC-10 / CH-02)

Responsable: Integrante 2. Este cambio agrega el rol `chofer`, su sesión, el límite
de acceso, la gestión de cuentas por el gerente y el panel inicial. Los viajes
asignados (CH-01, líder), la asignación al bus (CH-03, integrante 3) y el escáner
de abordaje (CH-04, integrante 4) se conectan sobre este contrato.

## Base de datos

Script `database/init/rutaec_rol_chofer.sql` (Docker lo aplica en bases nuevas como
`05-rutaec-rol-chofer.sql`). En una base existente se aplica una vez; es idempotente y
no borra datos:

```bash
docker compose exec -T postgres sh -c 'psql -U "$POSTGRES_USER" -d "$POSTGRES_DB" -v ON_ERROR_STOP=1' < database/init/rutaec_rol_chofer.sql
```

- Agrega `CHOFER` a los `CHECK` de `roles` y `miembros_cooperativa`.
- Completa el catálogo `roles` con los cinco roles (`ON CONFLICT DO NOTHING`). En una base
  nueva el catálogo quedaba vacío y cualquier asignación de personal fallaba por la llave
  foránea `miembros_cooperativa_rol_fkey`.
- No cambia `schema.prisma`: el rol es un texto del catálogo.

## Contrato de sesión

| Dato | Valor |
| --- | --- |
| Rol en PostgreSQL | `miembros_cooperativa.rol = 'CHOFER'`, activo, en una cooperativa activa |
| Rol en la sesión | `chofer` |
| `coopId` | La cooperativa de su membresía (sale del servidor, nunca del formulario) |
| Inicio en el frontend | `/chofer` |

Un chofer inactivo, o de una cooperativa inactiva, no tiene rol: el login y cualquier
sesión abierta responden 403 ("La cuenta no tiene un rol habilitado").

## Alcance cerrado

`middlewares/alcance-chofer.ts` se aplica dentro de `autenticar` y del control de sesión
de boletos. El chofer solo puede usar:

| Prefijo | Para qué |
| --- | --- |
| `/api/usuarios/*` | Su sesión, perfil, cambio de clave y correo |
| `/api/notificaciones` | Sus avisos |
| `/api/chofer/*` | Reservado para sus viajes (CH-01) y el abordaje (CH-04) |

Cualquier otra ruta responde 403, aunque solo exija sesión. Así una ruta nueva no queda
abierta para el chofer por descuido.

## Gestión de choferes (gerente)

Solo el gerente de la cooperativa (`autorizarRoles("cooperativa")` y `comprobarGerente`).
Las acciones que modifican datos exigen la cabecera `Origin` del frontend.

| Método y ruta | Cuerpo | Respuesta |
| --- | --- | --- |
| `GET /api/choferes` | — | Choferes de su cooperativa: datos, estado y verificación de correo. |
| `POST /api/choferes` | `nombres`, `apellidos`, `correo`, `numero_documento`, `telefono`, `clave` | 201. Cuenta nueva con el correo por verificar (mismas reglas que el oficinista). |
| `PATCH /api/choferes/:id/estado` | `{ "activo": false }` | Activa o desactiva. Al desactivar se revocan sus sesiones. |

Un chofer de otra cooperativa responde 404, igual que uno inexistente.

## Cuenta del chofer

- **Verificación de correo:** en el primer ingreso usa "Verifica tu correo" del login,
  igual que el oficinista.
- **Recuperación de clave:** el flujo existente no depende del rol; funciona igual.
- **Perfil:** `/perfil` permite ver sus datos y cambiar su contraseña.

## Frontend

- `/chofer`: panel inicial con su saludo y cooperativa, su cuenta, los pasos para validar
  un boleto y un estado vacío útil hasta que existan viajes asignados (CH-01).
- `/cooperativa?seccion=choferes`: pestaña "Equipo de choferes" con indicadores,
  búsqueda, filtros, registro en un formulario emergente y activación o desactivación.
- El chofer no puede abrir la búsqueda, la compra ni los paneles de otros roles.

## Pruebas

```bash
cd backend && npm test        # alcance-chofer.test.ts, choferes.test.ts, choferes.http.test.ts
cd frontend && node --test tests/rol-chofer.test.mjs
```

| Caso | Resultado |
| --- | --- |
| Chofer en `/api/usuarios/yo` | 200 con `rol: chofer` y su `coopId` |
| Chofer en `/api/pagos`, `/api/boletos/mios`, `/api/choferes`, `/api/oficinistas` | 403 |
| Gerente lista sus choferes | 200 |
| Desactivar sin cabecera `Origin` | 403 |
| Desactivar con `Origin` | 200 y sesiones revocadas |
| Login de un chofer desactivado | 403 |
| Rol que no existe en `miembros_cooperativa` | La base lo rechaza (`CHECK`) |
