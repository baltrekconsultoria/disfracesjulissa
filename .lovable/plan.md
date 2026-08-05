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

## Lista de tareas para Monday (copiar/pegar)

Columnas sugeridas en el tablero: Tarea | Responsable | Grupo | Duración | Depende de | Estado

**Grupo 1 — Definiciones y accesos (Días 1-2)**
1. Confirmar qué integración de WhatsApp está conectada a Kommo — Dueño del negocio — 1 día — sin dependencia
2. Confirmar si esa integración permite enviar archivos PDF por automatización — Dueño del negocio / proveedor — 1 día — depende de 1
3. Crear campos personalizados del lead en Kommo y entregar los IDs — Administrador de Kommo — 1 día — sin dependencia
4. Definir pipeline y etapa donde caerán los contratos — Administrador de Kommo — 0.5 día — depende de 3
5. Generar token de larga duración con permisos de leads, contactos, archivos y notas — Administrador de Kommo — 0.5 día — sin dependencia
6. Cargar el token y los IDs en el aplicativo como secretos — Lovable — 0.5 día — depende de 3 y 5
7. Definir formato de teléfono (+51) usado en Kommo — Administrador de Kommo — 0.5 día — sin dependencia

**Grupo 2 — Aplicativo: guardar el contrato (Días 3-6)**
8. Crear almacenamiento privado de contratos con acceso restringido — Lovable — 1 día — sin dependencia
9. Guardar el PDF automáticamente al confirmar la firma — Lovable — 1 día — depende de 8
10. Registrar en el alquiler la ruta del PDF, la fecha de envío y el lead de Kommo — Lovable — 0.5 día — depende de 9
11. Crear la tabla de cola de envíos (estado, intentos, error) — Lovable — 1 día — depende de 10
12. Validar formato de celular peruano al registrar/editar clientes — Lovable — 0.5 día — sin dependencia

**Grupo 3 — Integración con Kommo (Días 7-11)**
13. Función que busca o crea el contacto en Kommo por celular/DNI — Lovable — 1.5 días — depende de 6
14. Función que crea/actualiza el lead y lo mueve a la etapa definida — Lovable — 1 día — depende de 13
15. Función que sube el PDF a Kommo y lo adjunta al lead — Lovable — 1.5 días — depende de 14
16. Llenar los campos personalizados del lead (N° contrato, fechas, total, saldo) — Lovable — 0.5 día — depende de 15
17. Disparo automático al confirmar la firma — Lovable — 0.5 día — depende de 16
18. Reintentos automáticos programados para envíos fallidos — Lovable — 1 día — depende de 17

**Grupo 4 — WhatsApp (Días 12-13)**
19. Redactar el texto del mensaje de envío del contrato — Dueño del negocio + Lovable — 0.5 día — sin dependencia
20. Crear la plantilla de WhatsApp con documento adjunto y enviarla a aprobación de Meta — Administrador de Kommo / proveedor — 1 día (+ espera de aprobación) — depende de 19
21. Configurar el Salesbot/disparador en Kommo que envía el mensaje al recibir el contrato — Administrador de Kommo — 1 día — depende de 15 y 20
22. Verificar cobertura del costo por conversación iniciada — Dueño del negocio — 0.5 día — depende de 20

**Grupo 5 — Monitoreo, pruebas y salida a producción (Días 13-15)**
23. Badge "Enviado / Pendiente / Error" en el módulo de Alquileres — Lovable — 0.5 día — depende de 11
24. Pantalla de monitoreo de envíos con botón "Reenviar" — Lovable — 1 día — depende de 23
25. Prueba end-to-end: contrato con 1 disfraz — Lovable + mostrador — 0.5 día — depende de 21
26. Prueba end-to-end: contrato con varios disfraces — Lovable + mostrador — 0.5 día — depende de 25
27. Prueba con cliente nuevo y con cliente ya existente en Kommo — Lovable + mostrador — 0.5 día — depende de 25
28. Prueba de casos de error: celular inválido y Kommo sin respuesta — Lovable — 0.5 día — depende de 25
29. Capacitación al equipo de mostrador (guía de 1 página) — Supervisor de tienda + Lovable — 0.5 día — depende de 26
30. Activación en producción y monitoreo del primer día — Lovable + Dueño del negocio — 1 día — depende de 29


## Legal

El envío del contrato por WhatsApp es parte del servicio contratado. Los mensajes comerciales adicionales solo para clientes con "Sí autoriza" (cláusula 6 ya implementada); el flujo respetará esa marca.

## Detalles técnicos

- Storage privado + URLs firmadas de corta duración.
- Funciones nuevas con validación de sesión, Zod y reintentos exponenciales; job programado (`pg_cron` + `pg_net`) para reprocesar fallos.
- Tokens siempre como secretos del backend; nada de credenciales en el navegador.
