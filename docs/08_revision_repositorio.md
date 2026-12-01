# Revisión del repositorio — 30 de noviembre de 2026

Seguimiento: [#73](https://github.com/Alan77-bot/rutaec-app/issues/73).

## Línea base

Main d141d9d (v0.3.2), develop d3be0b5. Contenido idéntico con historial de merges diferente.
23 issues (2 abiertas), 49 PR (45 fusionados), 45 ramas y cinco tags.
29 PR fusionados sin revisiones registradas; 13 con dos aprobaciones sobre el último commit y #27, #28, #30 sin dos aprobaciones vigentes sobre él.
Contar usuarios no acredita independencia. No se convierten revisiones posteriores en aprobaciones previas.
La regla existente estaba desactivada y no había workflows de CI versionados.

Tras autorización del propietario y confirmación de identidad, la regla quedó activa: dos aprobaciones, invalidación de revisiones antiguas, aprobación del último push, resolución de conversaciones y bloqueo de borrado/force push, sin excepciones.

## Tag incorrecto

v0.3.0 apuntaba a 3d370f3, igual que v0.2.0. El destino correcto de la release #64 es ba889b3.
La corrección debe comunicarse en las notas publicadas, conservando aquí el destino anterior.
Una copia antigua debe actualizar ese tag explícitamente tras verificar el destino. No cambiar los demás tags.
Corregir una referencia no modifica commits ni autorías.

## Cambios de esta rama

Ejemplos de entorno sin secretos reales, instrucciones, Node 24.19.0, PostgreSQL 17, licencia pendiente sin anuncio MIT, citación del software y paquetes alineados con 0.3.2.
Tests incluyen tests/ y compilan antes de leer dist; lint cubre JS/JSX. CI comprueba frontend/backend y PostgreSQL aislado.

Verificación local: lint y build del frontend correctos, 21 tests de frontend aprobados; backend compilado con 166 tests aprobados y 15 omitidos por falta de base de integración. La ejecución del backend necesitó permitir conexiones HTTP temporales a localhost. No se usó una base operativa para esta comprobación.

La ejecución posterior con PostgreSQL 17 efímero, esquema y datos preparados desde cero aprobó 205 tests de backend sin omisiones. Los jobs Frontend y Backend e integración pasaron en GitHub Actions: https://github.com/Alan77-bot/rutaec-app/actions/runs/46563388206 . El PR #74 contiene las correcciones; todavía requiere revisión independiente antes del merge.
No se modifican ventas operativas ni se borran ramas ajenas.

## Decisiones humanas pendientes

Dos revisores independientes deben revisar este PR y el #71. No se permite merge solo porque no existan conflictos.
La licencia requiere acuerdo de sus titulares; mientras tanto no se declara una licencia de distribución.
No inventar capturas históricas pendientes; adjuntar evidencia nueva con fecha y versión.
Limpiar ramas antiguas solo tras verificar integración y coordinar con sus responsables. Conservarlas no es un fallo funcional.
Esta revisión no certifica seguridad completa, entrega SMTP ni pagos bancarios reales.
