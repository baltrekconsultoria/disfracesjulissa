# Envío automático del contrato: Aplicativo → Kommo → WhatsApp

Objetivo: al firmarse un contrato en el aplicativo, el PDF llega solo al cliente por WhatsApp, usando Kommo como canal. Sin pasos manuales.

## Situación actual (verificada)

- El PDF se arma en el navegador (`ContractPDF.ts`) y solo se descarga al equipo (`doc.save(...)`). No queda guardado en ningún lado: hoy no existe un archivo que Kommo pueda enviar.
- Ya hay conexión probada con Kommo (`kommo-update-test` + secretos `KOMMO_SUBDOMAIN`, `KOMMO_ACCESS_TOKEN`) que actualiza un lead. Esa base se reutiliza.
- Los clientes ya tienen `telefono`, `dni` y marca de consentimiento de datos (`acepta_datos_personales`).
- Solo existe el bucket `disfraz-fotos`; falta uno privado para contratos.

## Qué se necesita EXACTAMENTE, por cada lado

### A. Lado APLICATIVO (lo desarrollo yo aquí)

Desarrollos:
1. Bucket privado `contratos` + política de acceso solo para personal autenticado.
2. Guardar el PDF al confirmar la firma: subir el archivo y registrar su ruta en el alquiler (columnas nuevas: `contrato_pdf_path`, `contrato_enviado_at`, `kommo_lead_id`).
3. Tabla `kommo_envios`: alquiler, N° contrato, lead, estado (pendiente/enviado/error), intentos, respuesta, fechas.
4. Columnas en `clientes`: `kommo_contact_id`, `kommo_lead_id` (para no duplicar contactos).
5. Edge Function `kommo-sync-lead`: busca el contacto por celular/DNI en Kommo; si no existe, lo crea con su lead.
6. Edge Function `kommo-send-contrato`: sube el PDF a Kommo, lo adjunta al lead (nota/archivo) y actualiza los campos personalizados del lead.
7. Disparo automático al confirmar la firma (sin botón) + reintentos con job programado para los que fallen.
8. UI: badge "Contrato enviado / Pendiente / Error" en Alquileres y pantalla simple de monitoreo con botón "Reenviar".
9. Validación de formato de celular peruano al registrar/editar clientes (sin número válido no hay WhatsApp).

Conocimiento requerido: React + Edge Functions + Postgres/RLS + Storage. Todo esto ya está cubierto por el stack actual.

### B. Lado KOMMO (lo hace el administrador de la cuenta, con mi guía)

Necesito que exista/me confirmen:
1. **Plan de Kommo con automatizaciones/Salesbot** (los planes básicos limitan los disparadores).
2. **Token de larga duración** con permisos de: leads, contactos, **archivos** y notas. El token actual solo se probó para actualizar un lead; hay que confirmar permisos de archivos.
3. **Campos personalizados del lead** creados y sus IDs numéricos: N° contrato, fecha recoge, fecha devuelve, total, saldo, link del contrato, estado de envío.
4. **Pipeline y etapa** donde deben caer los contratos (ej. "Contrato generado").
5. **Salesbot / disparador** que, al recibir el contrato en el lead, envíe el mensaje + PDF al WhatsApp del cliente.
6. **Formato del teléfono** que Kommo usa para identificar contactos (+51...), para que el aplicativo mande el mismo formato.

Conocimiento requerido: API v4 de Kommo (leads, contacts, files, notes), configuración de campos personalizados y Salesbot.

### C. Lado WHATSAPP (definición comercial + proveedor)

1. **Qué integración de WhatsApp usa Kommo hoy**: WhatsApp Business API oficial (vía proveedor) o una integración no oficial del marketplace. Esto cambia todo lo demás.
2. **Número de WhatsApp Business** conectado y verificado en Kommo.
3. **Ventana de 24 horas**: si el cliente no escribió en las últimas 24 h, solo se puede iniciar conversación con una **plantilla (template) aprobada por Meta**. Hay que crear y aprobar una plantilla del tipo "Su contrato N° {{1}} está adjunto" con documento adjunto.
4. **Soporte de envío de documentos (PDF)** en el plan contratado; algunas integraciones solo permiten texto.
5. **Costo por conversación** (Meta cobra por plantilla iniciada por el negocio) y quién lo asume.

Conocimiento requerido: reglas de WhatsApp Business API (ventana 24 h, plantillas, categorías de mensaje) y administración del proveedor conectado a Kommo.

### Bloqueantes que hay que resolver antes de programar

- Si el WhatsApp de Kommo es una integración no oficial, puede no permitir enviar PDFs por automatización; ahí el plan B es enviar el **link seguro al contrato** en el texto del mensaje.
- Si el token de Kommo no tiene permiso de archivos, hay que generarlo de nuevo.

## Flujo objetivo

```text
Firma en el aplicativo
   -> PDF guardado en almacenamiento privado
   -> busca/crea contacto + lead en Kommo (por celular / DNI)
   -> adjunta PDF y actualiza campos del lead
   -> Kommo dispara el envío por WhatsApp
   -> el aplicativo marca "Contrato enviado"
```

## Plan de 15 días

- **Días 1-2 — Definiciones y accesos.** Confirmar puntos B y C, crear campos personalizados en Kommo, validar permisos del token.
- **Días 3-4 — Guardar el contrato.** Bucket privado, subida al firmar, botón para reabrir el PDF desde el detalle del alquiler.
- **Días 5-6 — Registro de envíos.** Tabla `kommo_envios` con estados y reintentos.
- **Días 7-8 — Identificación del cliente.** `kommo-sync-lead` y guardado de IDs de Kommo en el cliente.
- **Días 9-10 — Envío a Kommo.** `kommo-send-contrato` con manejo de errores reales de Kommo y reintentos.
- **Día 11 — Automatización.** Disparo al confirmar la firma; botón "Reenviar" solo de respaldo.
- **Día 12 — Salida a WhatsApp.** Salesbot/disparador en Kommo, texto del mensaje y horario.
- **Día 13 — Visibilidad.** Badge de estado en Alquileres y pantalla de monitoreo.
- **Día 14 — Pruebas end-to-end.** 1 disfraz, multi-disfraz, cliente nuevo/existente, celular inválido, Kommo caído, PDF legible en el WhatsApp real.
- **Día 15 — Producción.** Activación, guía corta al equipo, monitoreo del primer día.

## Legal

El envío del contrato por WhatsApp es parte del servicio contratado. Los mensajes comerciales adicionales solo para clientes con "Sí autoriza" (cláusula 6 ya implementada); el flujo respetará esa marca.

## Detalles técnicos

- Storage privado + URLs firmadas de corta duración.
- Funciones nuevas con validación de sesión, Zod y reintentos exponenciales; job programado (`pg_cron` + `pg_net`) para reprocesar fallos.
- Tokens siempre como secretos del backend; nada de credenciales en el navegador.
