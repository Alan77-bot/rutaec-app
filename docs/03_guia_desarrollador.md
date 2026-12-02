# Guía del Desarrollador y Despliegue

**Proyecto:** RutaEC — Sistema de Venta de Pasajes Interprovinciales en Ecuador  
**Carrera:** Ingeniería de Software — FISEI — Universidad Técnica de Ambato (UTA)  

---

## 1. Requisitos del Entorno
Para trabajar en el proyecto localmente se requiere:
* **Node.js:** Versión 20.x o superior (`node -v`).
* **npm:** Versión 10.x o superior (`npm -v`).
* **Docker y Docker Compose:** Docker Desktop con soporte WSL2 en Windows o Linux nativo.
* **Git:** Configurado con nombre y correo institucional.

---

## 2. Configuración Inicial (Paso a Paso)

### 1. Clonar el repositorio
```bash
git clone https://github.com/tu-organizacion/rutaec-app.git
cd rutaec-app
git switch develop
```

### 2. Configurar variables de entorno
```bash
cp .env.example .env
cp .env.example backend/.env
```
Edita `.env` si deseas apuntar a una instancia remota de **Neon.tech** o mantén los valores por defecto para Docker local.

---

## 3. Ejecución con Docker Compose (Recomendado)
Docker Compose levanta el contenedor de PostgreSQL (puerto 5433), el Backend API (puerto 3000) y el Frontend Vite (puerto 5173):

```bash
docker compose up --build
```

Para detener los servicios:
```bash
docker compose down
```

---

### Actualización desde v0.3.2

Los scripts de `database/init/` se ejecutan automáticamente al inicializar una base vacía. Si conservas una base de v0.3.2, respáldala antes de aplicar los scripts pendientes y prueba primero la actualización sobre una copia. Conserva los volúmenes de la base y los archivos de la aplicación.

Para una base local con Docker Compose, ejecuta desde la raíz del repositorio en PowerShell con PostgreSQL activo. Detén el backend durante la migración para evitar escrituras. Guarda el respaldo fuera del repositorio y comprueba que se pueda restaurar en una base de prueba.

```powershell
docker compose stop backend
$respaldo = Join-Path $env:TEMP ('rutaec-pre-0.4.0-{0:yyyyMMdd-HHmmss}.dump' -f (Get-Date))
docker compose exec -T postgres sh -c 'pg_dump -U "$POSTGRES_USER" -d "$POSTGRES_DB" -Fc -f /tmp/rutaec-pre-0.4.0.dump && pg_restore --list /tmp/rutaec-pre-0.4.0.dump >/dev/null'
if ($LASTEXITCODE -ne 0) { throw 'No se pudo generar un respaldo válido.' }
docker compose cp postgres:/tmp/rutaec-pre-0.4.0.dump $respaldo
if ($LASTEXITCODE -ne 0) { throw 'No se pudo copiar el respaldo.' }
$respaldo
```

En una base que todavía está en v0.3.2, aplica estos complementos en este orden. Si la base ya tiene algunos, identifica cuáles están aplicados antes de ejecutar los restantes. Para una instancia administrada, usa el cliente `psql` conectado a la base de destino y el mismo orden.

```powershell
$migraciones = @(
  'codigos_frecuencia', 'grupos_frecuencias', 'categorias_asiento',
  'tarifas_frecuencia', 'programaciones', 'publicidad', 'publicidad_selecciones',
  'rol_chofer', 'personal_bus', 'viajes_chofer', 'planos_bus',
  'flota_historial', 'numeracion_bus', 'valoraciones'
)
foreach ($nombre in $migraciones) {
  Get-Content -Raw -LiteralPath "database/init/rutaec_$nombre.sql" |
    docker compose exec -T postgres sh -c 'psql -U "$POSTGRES_USER" -d "$POSTGRES_DB" -v ON_ERROR_STOP=1'
  if ($LASTEXITCODE -ne 0) { throw "Falló la migración $nombre." }
}
docker compose up -d --build
```

La imagen del backend regenera el cliente de Prisma al construirse. Comprueba `http://localhost:3000/api/health`, el inicio de sesión y la consulta de viajes después de actualizar. Si ejecutas el backend sin Docker, regenera el cliente de Prisma antes de iniciarlo. Los datos sintéticos de `database/scripts/` se usan en QA.

---

## 4. Ejecución en Modo Desarrollo (Local sin Contenedores)

### Backend:
```bash
cd backend
npm install
npx prisma generate
npm run dev
```
El servidor backend iniciará en `http://localhost:3000` con recarga en vivo (`tsx watch`).

### Frontend:
```bash
cd frontend
npm install
npm run dev
```
La aplicación web estará disponible en `http://localhost:5173`.

---

## 5. Comandos Útiles de Prisma y Base de Datos
* **Generar cliente de Prisma:**
  ```bash
  cd backend && npx prisma generate
  ```
* **Aplicar SQL:** sigue la [actualización desde v0.3.2](#actualización-desde-v032) para esta release.
* **Abrir Prisma Studio (Explorador visual de datos):**
  ```bash
  cd backend && npx prisma studio
  ```

---

## 6. Verificación de Código y Calidad (Linter y Tipos)
Antes de enviar cualquier Pull Request:
```bash
# En backend
cd backend && npm run typecheck

# En frontend
cd frontend && npm run build
```
Ambos comandos deben finalizar sin errores tipográficos o de sintaxis TypeScript.
