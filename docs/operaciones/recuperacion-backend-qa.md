# AD-E01 / CDCA-43: simulación aislada de recuperación

Solicitud: https://yostinpenaloza18052.atlassian.net/browse/CDCA-43

Issue: https://github.com/Alan77-bot/rutaec-app/issues/122

Implementador Jostin; QA independiente prevista Dario Joel. Rama `feature/CDCA-43-simulacion-recuperacion-backend`, sobre los cambios locales anteriores. **Preparado, no ejecutado.** No es un incidente real ni una recuperación de producción. No hay tiempos, pruebas funcionales o resultados exitosos registrados todavía.

## Alcance y autorización

Ejercicio académico de un backend que deja de arrancar después de una actualización. La copia usa el proyecto Docker `rutaec-cdca43-qa`, red propia sin salida externa, volúmenes propios y puerto `127.0.0.1:53043`. No hereda el Compose principal, el `.env` del backend, almacenamiento de comprobantes ni datos de la aplicación local. PostgreSQL QA no publica puertos. Las credenciales declaradas son ficticias y exclusivas de QA. El contenedor de restauración usa otra base y otro volumen.

Antes de ejecutar, Dario Joel debe confirmar en CDCA-43 que acepta el ejercicio, su autoridad, ventana y copia QA. Registrar fecha, alcance, responsables y disponibilidad de compañeros. El paso a Implementing autoriza preparar esta entrega; no reemplaza el acuerdo explícito del ensayo. El parámetro `Autorizacion` registra una referencia, no verifica ni crea por sí mismo una aprobación de Jira.

La indisponibilidad prevista afecta solo QA, con ventana propuesta hasta 30 minutos; no es tiempo medido. Si no se dispone de una línea base funcional, datos sintéticos y respaldo restaurable, no simular el fallo.

## 1. Preparar e inventariar

Desde la raíz del repositorio y con el árbol limpio en un commit exacto:

```powershell
.\qa\cdca43\recuperacion.ps1 -Accion Preparar
```

El script construye una imagen local desde ese commit, fija su ID `sha256`, registra hashes de SQL, esquema y configuración e inicia exclusivamente QA. No crea un tag Git ni cambia ramas. La imagen es una **candidata de línea base**, no una versión estable certificada hasta validar los flujos.

Inventario y evidencias locales quedan en `.qa-cdca43/`, excluido de Git. El script rechaza recursos QA preexistentes sin inventario; no reutiliza ni elimina volúmenes automáticamente. Si la preparación falla, conservar inventario y revisar el entorno; no volver a Preparar sobrescribiendo evidencias. Estado se consulta así:

```powershell
.\qa\cdca43\recuperacion.ps1 -Accion Estado
```

Preparar datos **solo ficticios** en la base QA. No importar un respaldo real o de la aplicación compartida. Revisar los fixtures disponibles y su compatibilidad antes de cargarlos; la preparación no los ejecuta automáticamente ni crea credenciales reales. Utilizar un cliente API contra `http://127.0.0.1:53043`; la interfaz habitual en 5173 sigue apuntando a la aplicación local y no certifica esta copia.

Validar y documentar login, consulta de viajes, reserva y pago de prueba antes de elegir esta imagen como referencia. Registrar IDs sintéticos y estados, y comprobar ausencia de duplicados. SMTP está vacío y la tarjeta está en demostración; no existen cobros reales ni entrega externa de correo. Detener escrituras de prueba antes del respaldo y durante el ensayo.

## 2. Respaldar y comprobar restauración

```powershell
.\qa\cdca43\recuperacion.ps1 -Accion Respaldar
.\qa\cdca43\recuperacion.ps1 -Accion VerificarRestauracion
```

El respaldo custom de PostgreSQL se crea dentro del contenedor y se copia como archivo, evitando canalizaciones binarias de PowerShell. Guarda hash y conteos de usuarios, viajes, compras, pagos y boletos. Se restaura en el servicio secundario `restauracion` y base `rutaec_cdca43_restauracion`, nunca sobre el origen. `pg_restore` aborta ante error y no usa `--clean`; un destino previamente restaurado no se sobreescribe. No se elimina nada automáticamente.

Un hash correcto y conteos iguales no certifican valores, estados, archivos adjuntos ni compatibilidad funcional completa. Revisar filas/IDs, estructura, restricciones y datos relevantes en la copia restaurada y registrar evidencias. Si falla la restauración o la validación inicial, no continuar. Los archivos adjuntos quedan en volumen QA: el fallo no los modifica y este procedimiento no pretende certificar la recuperación de almacenamiento de AD-E02.

## 3. Simular el fallo autorizado

Solo después de confirmar autorización, línea base y restauración:

```powershell
# Sustituir por la referencia real de decisión y ventana registrada en Jira.
.\qa\cdca43\recuperacion.ps1 -Accion SimularFallo -Autorizacion 'CDCA-43: referencia real de aprobación del ensayo'
```

El override sustituye únicamente el comando del backend QA por un proceso que imprime el marcador SIMULACION y termina con código 43. No instala una dependencia rota, no corrompe la imagen ni altera el esquema. Es un fallo de arranque controlado, no evidencia de una actualización real fallida. No utilizar el override con el Compose principal.

El script exige evidencia local de restauración, hash coincidente, conteos sin cambios y salud inicial. Registrar diagnóstico, estado del contenedor y código de salida. La autorización y el resultado observado se guardan con hora UTC. Si se observa otra salida, detener y analizar; no registrar el caso como aprobado.

## 4. Recuperar y verificar

```powershell
.\qa\cdca43\recuperacion.ps1 -Accion Recuperar
```

Usa el Compose QA sin override y la **misma imagen por ID** del inventario. No hace pull de latest, no vuelve a construir otra versión y no restaura la base de origen. Comprueba salud HTTP, consulta SQL en PostgreSQL y conexión desde Prisma dentro del backend, además de los conteos iniciales. El fallo no aplicó migraciones, por lo que no hay migración inversa que ejecutar. Ante incompatibilidad de esquema en un ejercicio distinto, detener y tramitar un plan específico, sin SQL destructivo improvisado.

Después repetir los mismos flujos críticos y comparar IDs/estados/datos, no solo números. El evento de recuperación de arranque y conteos **no equivale a éxito funcional ni aprobación QA**. El script registra duración real de cada fase; calcular también indisponibilidad entre eventos observados. No reemplazar resultados faltantes por tiempos estimados.

## 5. Evidencias, revisión posterior y cierre

Completar [la plantilla de informe](../../qa/cdca43/informe-plantilla.md) con fechas reales, versión e imagen, decisión, casos T1–T6, evidencias sin secretos, mediciones, causa simulada, medidas preventivas y pendientes. Dario Joel revisa la versión exacta y registra su decisión. Conservar fallos y correcciones, sin presentar la simulación como incidente de producción.

Resultados técnicos actuales: parser PowerShell válido y `docker compose ... config --quiet` válido. **No se ha arrancado QA ni ejecutado respaldo, restauración, fallo o recuperación con este paquete.** Las pruebas se pospusieron por indicación del usuario. Sin push ni PR, aprobación QA o cierre de CDCA-43.

Reversión de esta entrega: revertir sus commits por PR. Los scripts no modifican el Compose principal ni el backend habitual. No incluyen borrado automático de contenedores, imágenes, bases o volúmenes; cualquier limpieza posterior debe revisar nombres y conservar evidencias antes de decidir. No utilizar `down -v`, prune ni restauración de una base compartida como parte de este ejercicio.
