# Historial de versiones

## 0.4.0

- El gerente administra rutas, paradas y frecuencias juntas, con códigos automáticos, autorizaciones por grupo de buses y tarifas por tramo y categoría.
- La hoja de ruta muestra turnos por unidad y fecha. Permite simular rotaciones, sustituir buses, recuperar borradores, publicar viajes y descargar la programación en PDF.
- La flota admite planos por piso, categorías de asiento, numeración de unidades y asignaciones de personal. Los viajes conservan su plano histórico.
- El chofer consulta sus viajes asignados y puede verificar boletos por QR o código manual y registrar el abordaje. La aplicación rechaza un segundo registro del mismo boleto.
- La portada muestra frecuencias destacadas, con selección e historial de cupos de patrocinio. La compra admite varios pasajeros y el cliente puede valorar viajes elegibles.
- Se documentó y verificó una simulación de recuperación del backend en un entorno aislado de QA.

Para actualizar una base existente, sigue el [orden de migraciones y respaldo](docs/03_guia_desarrollador.md#actualización-desde-v032).

## 0.3.0 — En preparación

### Funcionalidades

- Navegación lateral adaptable por rol y con identidad visual de plataforma o cooperativa.
- Imágenes de buses desde el equipo y distribución de asientos por piso y categoría.
- Llegada estimada de frecuencias y gestión separada de mantenimiento y descansos.
- Venta presencial con datos del comprador, correo opcional y descuentos por pasajero.
- Pagos en efectivo y confirmación de pagos bancarios contrastados en ventanilla.
- Revisiones con imágenes y PDF integrados, filtros, responsables e historial.
- Mejoras en reservas, reportes y descarga e impresión de boletos y comprobantes.

### Correcciones

- Evita reenvíos automáticos innecesarios de códigos de verificación del personal.
- Aplica el color de plataforma al pie general y mantiene la identidad propia de cada cooperativa.

### Actualización

- Aplicar `database/init/rutaec_ventanilla.sql` en bases existentes y regenerar Prisma.
- Docker aplica los scripts de inicialización únicamente a bases nuevas.
- Consultar `docs/07_redisenio_roles.md` para los flujos y la validación.

### Alcance

- La tarjeta es una demostración sin cobro real, habilitada en el entorno local de Docker.
- El comprobante de venta es no fiscal; no incluye integración de facturación electrónica SRI.
- No incluye módulo de chofer.

### Publicación

La versión se publica después de revisar e integrar la release en `main`. El tag
anotado `v0.3.0` debe apuntar al commit de integración en `main`. Las correcciones y
el ajuste de versiones regresan a `develop` mediante el segundo PR de la release.
No eliminar la rama release hasta integrar ambos PR.
