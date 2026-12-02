# Cambio estándar: actualización de información de atención (AD-S02 · CDCA-54 · #93)

Documento de trabajo. Los procedimientos estándar y de emergencia **requieren aprobación previa**
(manual ACS de Jira/GitHub) y no acreditan pruebas ya ejecutadas. Datos sin secretos.

## AD-S02 · Actualización de información de atención de una cooperativa (cambio estándar propuesto)

**Autoridad que lo preaprueba:** aprobadores de Jira (Dario Joel y Jostin). Pendiente de confirmar que el
ingeniero acepta cambios operativos de contenido como estándar.

**Alcance repetible:** actualizar los datos de contacto publicados de **una** cooperativa
(correo, teléfono, dirección, sitio web, Facebook, Instagram, WhatsApp) mediante la gestión existente
`PATCH /api/cooperativas/:id/personalizacion` (pantalla de personalización del gerente).
No cambia salidas, reservas, cobros ni boletos emitidos. Los horarios de frecuencias y viajes pertenecen al líder.

> **Hallazgo que impide cumplir el criterio completo hoy.** (1) No existe un campo de *horario de atención*
> en `cooperativas` ni en la personalización. (2) La personalización no conserva los valores anteriores ni
> deja registro de auditoría. Por eso, **añadir el horario de atención** o **guardar historial automático**
> es desarrollo nuevo y debe tramitarse como **cambio normal**, no como estándar. Hasta entonces el
> procedimiento cubre solo los datos de contacto existentes y la reversión se apoya en el registro manual de abajo.

**Se usa como estándar si:** cambian únicamente los campos de contacto listados, por el gerente de esa cooperativa,
con datos verificados por la cooperativa. **Es cambio normal si:** hace falta un campo, pantalla, migración o
cambio de permisos, o se tocan colores/imágenes.

**Pasos**
1. Recibir la petición de la cooperativa por su gerente (no por terceros) y comprobar identidad y cooperativa.
2. Registrar los **valores actuales** (captura de la pantalla de personalización o `GET /api/cooperativas/:id/personalizacion`) en el registro de ejecución.
3. El gerente inicia sesión con su cuenta y edita en *Personalización*. El servidor valida formato (correo válido, enlaces `http(s)`, teléfono, dirección y correo obligatorios, máximo 500 caracteres).
4. Comprobar la portada y el boleto de una compra de prueba: los contactos nuevos se ven; salidas, precios y boletos ya emitidos no cambian. Revisar también en celular.
5. Completar el registro.

**Reversión:** repetir el paso 3 con los valores registrados en el paso 2. Si el error se detecta tarde y no se guardaron
valores, la cooperativa debe confirmar los correctos; no se restaura la base completa por este cambio.

**Registro de cada ejecución** (fecha, solicitud, cooperativa, quién lo hizo y quién lo aprobó, campos, valor anterior y nuevo, resultado):

| Fecha | Solicitud | Cooperativa | Ejecutó | Campos cambiados | Valor anterior | Valor nuevo | Resultado |
|---|---|---|---|---|---|---|---|
