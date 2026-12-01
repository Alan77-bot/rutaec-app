# Desarrollo, instalación y pruebas

## Entorno

Git, Node 24.19.0, npm y Docker Desktop con motor Linux para PostgreSQL 17.
Clonar https://github.com/Alan77-bot/rutaec-app.git, entrar y cambiar a develop.

```powershell
Copy-Item .env.example .env
Copy-Item backend/.env.example backend/.env
docker compose up --build -d
docker compose ps
```

No sobrescribir configuración existente. Los ejemplos son locales: API 3000, frontend 5173 y PostgreSQL 5433.
Sin SMTP el correo solo se guarda localmente en desarrollo. Configurar SMTP_USER/SMTP_PASS para entrega real con el transporte Gmail existente.

## Desarrollo local

Mantener PostgreSQL iniciado y alinear DATABASE_URL con el .env raíz.
Desde backend: npm ci, npx prisma generate y npm run dev.
Desde otra terminal en frontend: npm ci y npm run dev.
La URL local usa localhost:5433; Compose usa postgres:5432.

## Primer administrador en una base nueva

No se garantiza una cuenta ni contraseña pública de administrador.
Registrar una cuenta en la interfaz y verificarla en Correo local. Desde una conexión PostgreSQL local autorizada, conceder ADMINISTRADOR al correo propio:

```sql
BEGIN;
SET search_path TO rutaec, public;
INSERT INTO roles(codigo, nombre) VALUES ('ADMINISTRADOR', 'Administrador')
ON CONFLICT (codigo) DO NOTHING;
INSERT INTO roles_globales(usuario_id, rol)
SELECT id, 'ADMINISTRADOR' FROM usuarios
WHERE correo = 'REEMPLAZAR_POR_TU_CORREO' AND activo AND correo_verificado_en IS NOT NULL
ON CONFLICT DO NOTHING;
COMMIT;
```

Verificar que se insertó el rol, cerrar sesión y entrar otra vez. La concesión requiere acceso administrativo a la base; no se ofrece en el registro público.
No ejecutar preparadores DEMO en bases operativas.

## Datos existentes

Respaldar antes de actualizar. Los SQL se inicializan en orden: schema, catálogo, configuración, ventanilla. Revisar cuáles ya fueron aplicados.
No ejecutar migraciones Prisma desde un esquema vacío sobre una base existente. SQL y Prisma deben mantenerse alineados; regenerar cliente al cambiar el modelo.
No borrar volúmenes para actualizar. Probar backup y restauración antes de cambiar almacenamiento.
Compose conserva su configuración de almacenamiento existente. Antes de reutilizar una instalación, comprobar los montajes y la ubicación real de PGDATA con docker inspect; no mover datos ni reemplazar volúmenes sin respaldo y restauración verificada.

## Calidad

Desde la raíz, después de npm ci en ambas carpetas y prisma generate desde backend:

```powershell
npm run typecheck --prefix backend
npm test --prefix backend
npm run lint --prefix frontend
npm test --prefix frontend
npm run build --prefix frontend
```

El pretest compila el backend antes de leer dist; se incluyen src y tests. Las pruebas de frontend se serializan.
No considerar una omisión como prueba aprobada.

## Integración aislada

CI inicia PostgreSQL 17 efímero y aplica los cuatro SQL de init y database/scripts/datos_prueba_viajes.sql.
Ejecuta la suite con RUTAEC_TEST_DB=1, NODE_ENV=development y TARJETA_MODO_DEMO=true. Las credenciales son sintéticas; no se conecta a Neon ni a bases operativas.
Los tests crean ventas y cuentas ficticias; nunca utilizar una base real.
Los archivos se ejecutan secuencialmente para evitar conflictos de asientos. Los fallos deben fallar el job; revisar cualquier omisión de pruebas opcionales.

## Entrega

Adjuntar comandos, resultados y límites reales al PR. Compilar no sustituye comprobar un flujo completo.
Consultar CONTRIBUTING.md y CHANGELOG.md.
