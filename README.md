# RutaEC 🚌

Plataforma académica de gestión y venta de pasajes interprovinciales en Ecuador.
Universidad Técnica de Ambato · FISEI · Software · Manejo y Configuración de Software.

## Estado y alcance

Última entrega funcional: [v0.3.2](https://github.com/Alan77-bot/rutaec-app/releases/tag/v0.3.2).
Main conserva entregas estables; develop integra cambios revisados.

- Administrador: cooperativas, usuarios, terminales, políticas e identidad de plataforma.
- Gerente: rutas, frecuencias, programación, flota, asientos e identidad de su cooperativa.
- Oficinista: venta presencial, revisiones, reservas e informes.
- Cliente: búsqueda, pasajeros, reservas, presentación de pagos y boletos PDF/QR.
- Tarjeta de prueba sin cobro real; comprobante no fiscal, sin integración SRI.
- El módulo completo de chofer no está incluido en estas versiones.

## Equipo

El historial conserva seis cuentas colaboradoras: Alan77-bot, dario20-13, juANO2202, Sebastian141005, Smyl0 y JonathanChisag.
La etapa actual se organiza en cuatro integrantes según la guía del curso. La reorganización no cambia las autorías históricas; el responsable vigente se registra en cada issue y PR.

## Tecnología

React 19, Vite 8, JavaScript/JSX y TypeScript; Express 5, Prisma 7 y PostgreSQL **17**.
Node **24.19.0**, indicado también en .nvmrc.

## Inicio local en PowerShell

Requisitos: Git y Docker Desktop con motor Linux activo. Node 24.19.0 para desarrollar y ejecutar pruebas fuera de Docker.

```powershell
git clone https://github.com/Alan77-bot/rutaec-app.git
Set-Location rutaec-app
git switch develop
Copy-Item .env.example .env
Copy-Item backend/.env.example backend/.env
docker compose up --build -d
docker compose ps
```

Los ejemplos son locales; sustituir sus valores antes de exponer servicios. No sobrescribir archivos .env existentes ni subirlos a Git.
Compose reemplaza DATABASE_URL por la conexión interna; para desarrollo local alinear la URL con los valores del .env raíz.

- Frontend: http://localhost:5173
- API: http://localhost:3000/api
- PostgreSQL: localhost:5433
- Sin SMTP en desarrollo, los correos se consultan en http://localhost:5173/correo-local con las credenciales de la cuenta solicitante. No se envían a un buzón real.

Los SQL de database/init solo inicializan bases nuevas. Una base existente requiere respaldo y revisión de scripts pendientes.
No usar docker compose down -v para actualizar: elimina datos.
Una base nueva no incluye una contraseña de administrador pública; consultar la guía de desarrollo para crear el primer administrador local.

## Desarrollo y calidad

```powershell
Set-Location backend
npm ci
npx prisma generate
Set-Location ../frontend
npm ci
Set-Location ..
npm run typecheck --prefix backend
npm test --prefix backend
npm run lint --prefix frontend
npm test --prefix frontend
npm run build --prefix frontend
```

El backend compila antes de probar y recoge src y tests. Las pruebas de integración requieren una base aislada y datos sintéticos; una omisión no equivale a una aprobación.
El [workflow CI](.github/workflows/ci.yml) ejecuta frontend, backend e integración contra PostgreSQL efímero sin credenciales de producción.

## Documentación

- [Gestión de configuración](docs/01_gestion_configuracion.md)
- [Arquitectura y datos](docs/02_arquitectura_y_datos.md)
- [Desarrollo, instalación y pruebas](docs/03_guia_desarrollador.md)
- [Manual de usuario](docs/04_manual_usuario.md)
- [Flujos actuales por rol](docs/07_redisenio_roles.md)
- [Historial de versiones](CHANGELOG.md)
- [Revisión del repositorio](docs/08_revision_repositorio.md)
- [Contribución](CONTRIBUTING.md), [seguridad](SECURITY.md) y [conducta](CODE_OF_CONDUCT.md)

## Licencia y citación

La licencia está **pendiente de acuerdo del equipo**; no se declara MIT. Consultar [LICENSE](LICENSE).
[CITATION.cff](CITATION.cff) identifica el software y su repositorio. Git conserva las contribuciones individuales.
