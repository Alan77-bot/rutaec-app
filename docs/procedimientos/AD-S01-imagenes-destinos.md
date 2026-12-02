# AD-S01 — Procedimiento de imágenes de destinos

Desarrollo inicial NORMAL: [CDCA-33](https://yostinpenaloza18052.atlassian.net/servicedesk/customer/portal/2/CDCA-33), [issue #79](https://github.com/Alan77-bot/rutaec-app/issues/79). Versionar esta herramienta no autoriza sustituciones futuras. Solo después de que el equipo registre la preautorización del procedimiento y su aceptación académica podrán tramitarse ejecuciones repetibles como ESTÁNDAR; cualquier ejecución fuera del alcance requiere una solicitud normal.

Responsable: integrante 3. Estado: procedimiento preparado; no ejecutado y sin sustitución de imágenes. La preautorización de uso debe quedar registrada por la autoridad del equipo. La autorización para preparar este procedimiento no acredita aprobación del ingeniero ni pruebas realizadas.

## Alcance y condiciones

Reutiliza las imágenes estáticas que `frontend/src/pages/Home.jsx` ya asigna a Latacunga, Riobamba, Quito, Guayaquil, Cuenca y Loja. No añade pantallas de destinos ni modifica rutas, frecuencias, tarifas, capacidad, compras, publicidad o datos PostgreSQL. La portada sigue obteniendo destinos vendibles de la API; una fotografía no crea un viaje.

El archivo conserva su nombre y formato: Latacunga usa `latacunga.png`; los demás usan `riobamba.jpg`, `quito-aerea.jpg`, `guayaquil.jpg`, `cuenca.jpg` y `loja.jpg`. No basta renombrar la extensión. Tamaño máximo 2 MB; dimensiones entre 320 x 180 y 8000 x 8000. Se recomienda una fotografía horizontal legible en móvil, con permiso para utilizarla y sin datos personales.

Si se necesita un destino nuevo, otro formato, modificar el diseño, cambiar la lógica del catálogo o desarrollar un gestor de imágenes, registrar un cambio normal separado. Este estándar solo sustituye recursos existentes mediante pasos conocidos.

## Preparación

1. Registrar la solicitud/ejecución en el mecanismo de control de cambios y verificar que este procedimiento está preautorizado para ese caso.
2. Identificar destino, responsable, archivo nuevo, motivo y ventana de actualización. Revisar licencia y contenido de la imagen.
3. Conservar cambios locales ajenos; trabajar en la rama correspondiente cuando el equipo autorice subir el cambio. No hacer push directo a `develop` o `main`.
4. Tener una copia del archivo nuevo fuera del directorio de publicación. La herramienta creará un respaldo y un registro fuera de Git y fuera del directorio público.

## Ejecución en Windows

Ejemplo orientativo; sustituir solicitud, responsable y ruta por datos reales. No se ha ejecutado este ejemplo:

```powershell
.\scripts\actualizar-imagen-destino.ps1 -Destino Quito -ArchivoNuevo 'C:\Imagenes\quito-nueva.jpg' -Solicitud 'CDCA-XX' -Responsable 'Nombre del responsable' -ProcedimientoAprobado
```

El indicador `ProcedimientoAprobado` declara que la aprobación se verificó; no consulta Jira ni concede una aprobación por sí mismo. El script comprueba formato, dimensiones, tamaño y huellas SHA-256. Respalda la imagen actual, registra solicitud y responsable y después sustituye mediante un archivo temporal. Si falla tras sustituir, restaura la copia anterior. No elimina otros recursos.

Guardar el `RespaldoId` y la ruta del registro devueltos. Los respaldos quedan en `%LOCALAPPDATA%\RutaEC\respaldos-imagenes-destinos`, nunca bajo `frontend/public` ni en el repositorio. No publicar respaldos con contenido privado. La herramienta no realiza commits, despliegues ni pruebas de la aplicación.

## Comprobación manual pendiente

El responsable abre la portada y selecciona un origen/fecha con viajes al destino actualizado, para que la tarjeta aparezca por datos reales. Actualiza el navegador sin caché, revisa imagen y texto en escritorio y móvil, y comprueba que los enlaces de búsqueda siguen conservando recorrido y fecha. Si esa fecha no tiene viajes al destino, eso no demuestra que falte la imagen; verificar con datos disponibles.

En una versión compilada o Docker, la imagen estática requiere reconstruir/publicar el frontend según el procedimiento del equipo. Actualizar el archivo local no despliega nada por sí mismo. Registrar capturas sin datos sensibles y el resultado real; no marcar comprobaciones pendientes como aprobadas.

## Reversión

Restaurar con el ID devuelto en la sustitución, conservando la misma identidad de destino:

```powershell
.\scripts\actualizar-imagen-destino.ps1 -Destino Quito -RespaldoId 'UUID-del-respaldo' -Solicitud 'CDCA-XX' -Responsable 'Nombre del responsable' -ProcedimientoAprobado
```

La restauración verifica que el respaldo corresponde al destino y a su huella, y crea un nuevo respaldo de la imagen que sustituye. Recargar o reconstruir el frontend, repetir la revisión visual y registrar el motivo de reversión. No borrar el volumen de PostgreSQL ni modificar compras para cambiar una fotografía.

## Registro de ejecución

| Dato | Valor real a completar |
|---|---|
| Solicitud / issue y autorización del procedimiento | Pendiente |
| Responsable y fecha de ejecución | Pendiente |
| Destino y archivo | Pendiente |
| RespaldoId y huellas antes/después | Pendiente |
| Resultado escritorio/móvil | Pendiente |
| Capturas y revisión | Pendiente |
| Reversión, si corresponde | Pendiente |
