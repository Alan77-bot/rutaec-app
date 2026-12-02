# AD-E01 / CDCA-43: simulación aislada de recuperación

Solicitud: https://yostinpenaloza18052.atlassian.net/browse/CDCA-43

Issue: https://github.com/Alan77-bot/rutaec-app/issues/122

Implementador Jostin; QA independiente prevista Dario Joel. Rama `feature/CDCA-43-simulacion-recuperacion-backend`, sobre los cambios locales anteriores. **Preparación, flujos iniciales y restauración secundaria comprobados el 02/12/2026; caída simulada y recuperación posteriores pendientes de confirmar ventana.** No es un incidente real ni una recuperación de producción. Véase el [informe de preparación](../../qa/cdca43/informe-preparacion-2026-12-02.md).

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

La copia nueva carga exclusivamente `datos_prueba_viajes.sql` (RUC 999..., placas TST, cuentas sin acceso) antes de instalar las autorizaciones de grupos, y aplica las migraciones aditivas de la versión integrada. No importar un respaldo real ni datos de la aplicación compartida. La interfaz habitual en 5173 sigue apuntando a la aplicación local y no certifica esta copia.

La salud HTTP y los flujos se comprueban desde el contenedor QA contra su puerto interno 3000. En Docker Desktop la red `internal` puede impedir el acceso desde Windows al mapeo 53043; no se elimina el aislamiento para evitar esa limitación. El rechazo de ese puerto del host no demuestra una caída del backend. Los comandos del procedimiento usan `docker compose exec` dentro de la copia.

Validar y documentar login, consulta de viajes, reserva y pago de prueba antes de elegir esta imagen como referencia:

```powershell
.\qa\cdca43\recuperacion.ps1 -Accion ValidarFlujos
```

El validador exige el nombre exacto de la base QA, host interno y marcador del ensayo. Crea una cuenta ficticia prevalidada y una compra con tarjeta demo, reintenta reserva y pago con sus claves originales y comprueba un solo pago/boleto; descarga el PDF. Guarda claves e IDs en el volumen QA para comparar después, sin cookies, contraseñas ni datos de tarjeta. Las credenciales de esta cuenta son exclusivas de la copia. SMTP está vacío; no hay cobros ni entrega externa de correo. Detener escrituras antes del respaldo y durante el ensayo.

## 2. Respaldar y comprobar restauración

```powershell
.\qa\cdca43\recuperacion.ps1 -Accion Respaldar
.\qa\cdca43\recuperacion.ps1 -Accion VerificarRestauracion
```

El respaldo custom de PostgreSQL se crea dentro del contenedor y se copia como archivo, evitando canalizaciones binarias de PowerShell. Guarda hash y conteos de usuarios, viajes, compras, pagos y boletos. Se restaura en el servicio secundario `restauracion` y base `rutaec_cdca43_restauracion`, nunca sobre el origen. `pg_restore` aborta ante error y no usa `--clean`; un destino previamente restaurado no se sobreescribe. No se elimina nada automáticamente.

Además de conteos se comparan huellas SHA-256 de filas completas de usuarios, viajes, compras, pagos, boletos, detalles, tarifas y asientos; también la estructura de columnas del esquema. Se usan funciones nativas de PostgreSQL sin instalar extensiones. Esto no certifica todos los objetos SQL, adjuntos ni todos los flujos. Si falla la restauración o validación inicial, no continuar. Los adjuntos quedan en volumen QA; el fallo no los modifica y este ejercicio no certifica la recuperación de almacenamiento AD-E02.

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

Después verificar los mismos IDs/estados/datos y reintentar el pago demo con su clave original:

```powershell
.\qa\cdca43\recuperacion.ps1 -Accion VerificarFlujos
```

El evento de recuperación de arranque, conteos y huellas **no equivale a aprobación QA**. La verificación posterior comprueba login nuevo, viaje, reserva confirmada, contenido exacto de compra/pago/boleto/detalle y descarga PDF, sin otra compra ni otro cobro. El script registra cada fase y el límite superior de indisponibilidad entre iniciar la recreación fallida y terminar las comprobaciones de recuperación; incluye esperas y verificación, no es una medida de precisión de milisegundos. No reemplazar resultados faltantes por estimaciones.

## 5. Evidencias, revisión posterior y cierre

Completar [la plantilla de informe](../../qa/cdca43/informe-plantilla.md) con fechas reales, versión e imagen, decisión, casos T1–T6, evidencias sin secretos, mediciones, causa simulada, medidas preventivas y pendientes. Dario Joel revisa la versión exacta y registra su decisión. Conservar fallos y correcciones, sin presentar la simulación como incidente de producción.

Resultados al 02/12/2026: parser PowerShell y Compose válidos, comprobación TypeScript del backend y del validador correctas; imagen QA construida y arrancada, flujo API inicial correcto y respaldo restaurado en una segunda base. Coinciden conteos, huellas de ocho tablas críticas y estructura de columnas. Prisma de la imagen lee correctamente la copia restaurada. **Todavía no se indujo el fallo ni se ejecutaron Recuperar/VerificarFlujos.** La aprobación de propuesta de Darío existe en Jira; queda pendiente confirmar la ventana concreta del ensayo. Sin push ni PR, aprobación QA final o cierre de CDCA-43.

Reversión de esta entrega: revertir sus commits por PR. Los scripts no modifican el Compose principal ni el backend habitual. No incluyen borrado automático de contenedores, imágenes, bases o volúmenes; cualquier limpieza posterior debe revisar nombres y conservar evidencias antes de decidir. No utilizar `down -v`, prune ni restauración de una base compartida como parte de este ejercicio.
