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

## Plan de 15 días con responsable

| Día | Actividad | Responsable | Qué usa / necesita |
|---|---|---|---|
| 1 | Definir qué integración de WhatsApp está conectada a Kommo y si permite enviar PDF | Dueño del negocio + soporte del proveedor | Cuenta Kommo, panel del proveedor de WhatsApp |
| 1-2 | Crear campos personalizados en el lead y pasar los IDs | Administrador de Kommo | Kommo: Ajustes > Campos personalizados |
| 2 | Generar token de larga duración con permisos de leads, contactos, archivos y notas | Administrador de Kommo | Kommo: Ajustes > Integraciones |
| 2 | Cargar ese token en el aplicativo como secreto | Yo (Lovable) | Secretos del backend |
| 3-4 | Bucket privado de contratos + guardar el PDF al firmar | Yo (Lovable) | Almacenamiento del aplicativo |
| 5-6 | Tabla de envíos con estados, intentos y errores | Yo (Lovable) | Base de datos |
| 7-8 | Función que busca o crea contacto y lead en Kommo por celular/DNI | Yo (Lovable) | API v4 de Kommo |
| 9-10 | Función que sube el PDF a Kommo, lo adjunta al lead y llena los campos | Yo (Lovable) | API v4 de Kommo (files + notes) |
| 11 | Disparo automático al confirmar la firma + reintentos programados | Yo (Lovable) | Backend del aplicativo |
| 12 | Crear el Salesbot/disparador que envía el mensaje por WhatsApp | Administrador de Kommo (con mi guía del texto) | Kommo: Salesbot / Automatizaciones |
| 12 | Crear y enviar a aprobación la plantilla de WhatsApp con documento adjunto | Administrador de Kommo o el proveedor | Meta Business Manager |
| 13 | Badge de estado y pantalla de monitoreo de envíos | Yo (Lovable) | Aplicativo |
| 14 | Pruebas end-to-end con un celular real del negocio | Yo + una persona de mostrador | Celular con WhatsApp, contratos de prueba |
| 15 | Activación en producción y capacitación corta al equipo | Yo + supervisor de tienda | Guía de 1 página |

## Qué hay que comprar o contratar

| Ítem | Quién lo contrata | Nota |
|---|---|---|
| Plan de Kommo que incluya Salesbot/automatizaciones | Dueño del negocio | Los planes básicos no permiten disparadores automáticos |
| Integración de WhatsApp Business API dentro de Kommo (proveedor oficial) | Dueño del negocio | Necesario para enviar PDF automáticamente y de forma estable |
| Número de WhatsApp Business dedicado y verificado | Dueño del negocio | No debe usarse en la app de WhatsApp normal en el celular |
| Saldo/crédito para conversaciones iniciadas por el negocio (Meta) | Dueño del negocio | Se paga por conversación iniciada con plantilla |
| Desarrollo en el aplicativo | Ya incluido | Lo hago yo aquí, sin costo extra de herramientas |

No se necesita comprar servidores ni almacenamiento adicional: el aplicativo ya tiene backend y almacenamiento.

## Lista para Monday: 10 actividades (copiar/pegar)

Columnas: Actividad | Responsable | Duración | Depende de | Entregable

| # | Actividad | Responsable | Duración | Depende de | Entregable |
|---|---|---|---|---|---|
| 1 | Definir integración de WhatsApp en Kommo: confirmar proveedor, número verificado, si permite enviar PDF por automatización y quién asume el costo por conversación | Dueño del negocio + proveedor | Días 1-2 | — | Confirmación escrita del canal y sus límites |
| 2 | Preparar Kommo: crear campos personalizados del lead (N° contrato, fechas, total, saldo, link, estado), definir pipeline y etapa, formato de teléfono +51, y generar token de larga duración con permisos de leads, contactos, archivos y notas | Administrador de Kommo | Días 1-2 | — | IDs de campos + etapa + token entregados |
| 3 | Cargar token e IDs en el aplicativo como secretos y validar conexión con el entorno real | Lovable | Día 2 | 2 | Prueba de conexión OK |
| 4 | Guardar el contrato: almacenamiento privado de PDFs, subida automática al confirmar la firma y registro de la ruta en el alquiler | Lovable | Días 3-5 | — | PDF guardado en cada firma |
| 5 | Cola de envíos y calidad de datos: tabla con estado, intentos y error; validación de celular peruano en clientes | Lovable | Días 5-6 | 4 | Cola operativa |
| 6 | Sincronizar cliente con Kommo: buscar o crear contacto y lead por celular/DNI y moverlo a la etapa definida | Lovable | Días 7-8 | 3, 5 | Lead creado sin duplicados |
| 7 | Enviar el contrato a Kommo: subir el PDF, adjuntarlo al lead, llenar los campos personalizados, disparo automático al firmar y reintentos programados | Lovable | Días 9-11 | 6 | Contrato adjunto en el lead |
| 8 | Activar el envío por WhatsApp: redactar el mensaje, crear y aprobar la plantilla con documento adjunto y configurar el Salesbot/disparador en Kommo | Administrador de Kommo + Dueño del negocio (texto con guía de Lovable) | Días 12-13 | 1, 7 | Mensaje con PDF llegando al cliente |
| 9 | Visibilidad en el aplicativo: badge "Enviado / Pendiente / Error" en Alquileres y pantalla de monitoreo con botón Reenviar | Lovable | Día 13 | 5 | Panel de control de envíos |
| 10 | Pruebas end-to-end (1 disfraz, varios disfraces, cliente nuevo y existente, casos de error), capacitación al equipo y salida a producción | Lovable + mostrador + supervisor | Días 14-15 | 8, 9 | Checklist firmado y flujo en producción |




## Legal

El envío del contrato por WhatsApp es parte del servicio contratado. Los mensajes comerciales adicionales solo para clientes con "Sí autoriza" (cláusula 6 ya implementada); el flujo respetará esa marca.

## Detalles técnicos

- Storage privado + URLs firmadas de corta duración.
- Funciones nuevas con validación de sesión, Zod y reintentos exponenciales; job programado (`pg_cron` + `pg_net`) para reprocesar fallos.
- Tokens siempre como secretos del backend; nada de credenciales en el navegador.
