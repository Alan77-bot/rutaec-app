# Cambio de emergencia: recuperación del almacenamiento (AD-E02 · CDCA-55 · #94)

Documento de trabajo. Los procedimientos estándar y de emergencia **requieren aprobación previa**
(manual ACS de Jira/GitHub) y no acreditan pruebas ya ejecutadas. Datos sin secretos.

## AD-E02 · Recuperación del almacenamiento de documentos (cambio de emergencia propuesto)

**Escenario propuesto, no un incidente declarado.** Si se ensaya, registrarlo como **simulación** en un entorno aislado
(no provocar fallos en la base compartida) y confirmar que el profesor admite ese formato.

**Síntomas:** fallan la carga de comprobantes o documentos de descuento, o la descarga de boletos/comprobantes
(errores 409/500, "no se pudo recibir el comprobante").

**Autorización acelerada:** registrar incidente, servicio afectado, impacto, urgencia, hora de inicio, responsable y la
autoridad que autoriza la intervención (aprobadores de Jira). Intervención mínima y proporcional.

**Diagnóstico (consulta de datos con sonda temporal de escritura):**
```
cd backend
npx tsx scripts/verificar-almacenamiento.ts
```
El script comprueba, para `COMPROBANTES_DIR`, `DOCUMENTOS_DIR` y `PERSONALIZACION_DIR`: que el directorio exista, que se
pueda escribir (con un archivo temporal que se borra), el espacio libre (mínimo `ALMACENAMIENTO_MINIMO_MB`, 200 por defecto) y
cuántos archivos registrados como `DISPONIBLE` faltan en disco. No borra ni regenera nada. Sale con código 1 si hay problemas.

Si el directorio no existe o la ruta es un archivo, informa un problema sin crear carpetas.
Una carpeta existente y escribible no demuestra que el volumen correcto esté montado:
comprobar también los montajes de Docker. No se ejecuta recuperación automáticamente.

**Intervención mínima autorizada** (según lo que muestre el diagnóstico)
- *Sin espacio:* liberar capacidad **sin tocar** `comprobantes`, `documentos` ni `personalizacion`; ampliar el disco/volumen o mover registros temporales ajenos.
- *Volumen sin montar o permisos:* comprobar que `compose.yaml` monta `rutaec_comprobantes_data`, `rutaec_documentos_data`
  y `rutaec_personalizacion_data`, y que el directorio sea escribible por el proceso del backend; reiniciar solo el servicio `backend`.
- *Archivos faltantes:* no volver a emitir ni a cobrar. Restaurar desde la copia de seguridad del volumen; si no existe,
  pedir el comprobante al titular y adjuntarlo mediante la **corrección** existente (no se crea otro pago).

**Prohibido:** volver a cobrar, duplicar boletos/comprobantes, borrar volúmenes, borrar registros de `archivos` para "limpiar",
ejecutar `docker compose down -v`.

**Verificación posterior:** subir un comprobante de prueba y descargarlo; abrir un comprobante y un documento anteriores;
descargar un boleto PDF y su QR; repetir el diagnóstico (sin ✖). Comprobar que un pago ya aprobado no se registró dos veces.

**Revisión posterior:** causa, acciones realmente ejecutadas, resultado, qué se recuperó, evidencias sin secretos y
acciones para que no se repita (alerta de espacio libre, copia periódica del volumen).

**Registro mínimo del incidente**

| Campo | Valor |
|---|---|
| Incidente y servicio afectado | |
| Real o simulación | |
| Impacto / urgencia | |
| Inicio y fin | |
| Autorizó y cuándo | |
| Acciones ejecutadas | |
| Resultado del diagnóstico antes / después | |
| Revisión posterior | |
