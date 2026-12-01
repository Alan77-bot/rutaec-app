# Contribuir a RutaEC

El historial conserva seis colaboradores; la etapa actual se organiza en cuatro integrantes. Cada issue registra su responsable vigente, sin cambiar autorías anteriores.

## Trabajo y commits

Revisar issues existentes y registrar problema, responsable, alcance, dependencias y criterios verificables.
Conservar cambios locales antes de actualizar. Partir de develop actualizado y crear feature/NUMERO-descripcion o fix/NUMERO-descripcion, sin tildes ni espacios.
Hacer commits atómicos: tipo(modulo): descripcion #NUMERO. Cada commit agrupa un cambio coherente y las pruebas necesarias.

Main contiene versiones estables; develop integra funcionalidades; release/* prepara entregas desde develop; hotfix/* corrige versiones estables desde main.

## Pruebas y PR

Ejecutar tipos y tests del backend, lint, tests y build del frontend. No presentar tests omitidos como aprobados.
Completar la plantilla, enlazar la issue y registrar evidencias reales, migraciones, documentación y reversión. Los cambios normales se proponen hacia develop.
Se requieren dos revisores independientes del autor y de colaboradores directos. Las aprobaciones deben corresponder al último commit. Si el líder es autor, otro integrante autorizado coordina la integración.
No hacer push directo ni force push a main/develop. No inventar aprobaciones históricas.

## Publicación

Abrir dos PR de release/hotfix: hacia main y hacia develop. Conservar la rama hasta integrar ambos.
Crear el tag anotado sobre el commit de integración en main y publicar notas verificadas.
Conservar tags anteriores; documentar cualquier corrección excepcional de una referencia publicada.
Los paquetes reflejan la última entrega y el changelog separa lo publicado de lo pendiente. No crear una release solo por editar documentación.

## Configuración y seguridad

Verificar el estado real de las protecciones en GitHub Settings: la documentación no activa reglas.
CI debe pasar antes de integrar. Versionar ejemplos sin secretos; no versionar .env reales, datos personales ni comprobantes bancarios reales.
Consultar SECURITY.md.

## Solicitudes formales

El acceso general está en [#72](https://github.com/Alan77-bot/rutaec-app/issues/72). Cuando corresponda el proceso formal del curso, seguir el registro específico; su existencia no demuestra aprobación.
