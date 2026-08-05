# Envío automático del contrato: Aplicativo → Kommo → WhatsApp

Objetivo: cuando se genera/firma un contrato en el aplicativo, el PDF llega solo al cliente por WhatsApp, usando Kommo como canal. Sin pasos manuales.

## Situación actual (verificada)

- El PDF del contrato se arma en el navegador (`ContractPDF.ts`) y solo se descarga al equipo (`doc.save(...)`). No queda guardado en ningún lado, así que hoy no hay archivo que Kommo pueda enviar.
- Ya existe una conexión probada con Kommo (`kommo-update-test`) que actualiza un lead con token seguro. Esa base se reutiliza.

Por eso el trabajo tiene dos mitades: primero **guardar** el contrato en la nube, después **empujarlo** a Kommo y que Kommo lo mande por WhatsApp.

## Flujo objetivo

```text
Firma en el aplicativo
   -> se genera el PDF y se guarda en almacenamiento (link privado)
   -> el aplicativo busca/crea el lead+contacto en Kommo (por celular/DNI)
   -> adjunta el PDF y actualiza campos del lead (N° contrato, fechas, monto, link)
   -> Kommo dispara el envío por WhatsApp al cliente
   -> Kommo devuelve el resultado y el aplicativo marca "Contrato enviado"
```

## Plan de 15 días

### Días 1-2 — Definiciones y accesos
- Confirmar con el negocio: número de WhatsApp Business conectado a Kommo, plantilla del mensaje, y quién autoriza el envío.
- Crear en Kommo los campos personalizados del lead: N° contrato, fecha recoge, fecha devuelve, total, saldo, link del contrato, estado de envío.
- Verificar permisos del token de Kommo (leads, contactos, archivos, notas).

### Días 3-4 — Guardar el contrato en la nube
- Crear bucket privado de contratos.
- Al confirmar la firma, subir el PDF generado y registrar su ruta en el alquiler.
- Botón para reabrir/descargar el contrato desde el detalle del alquiler.

### Días 5-6 — Registro de envíos
- Nueva tabla de envíos a Kommo: alquiler, N° contrato, lead, estado (pendiente/enviado/error), intentos, respuesta, fecha.
- Los envíos se encolan; nada se pierde si Kommo falla.

### Días 7-8 — Identificación del cliente en Kommo
- Función que busca el contacto por celular (y DNI como respaldo); si no existe, lo crea junto con su lead.
- Guardar el ID de lead/contacto en el cliente del aplicativo para no duplicar en futuros alquileres.

### Días 9-10 — Envío del contrato a Kommo
- Función que sube el PDF a Kommo, lo adjunta al lead como nota/archivo y actualiza los campos personalizados.
- Manejo de errores reales de Kommo (token, permisos, límite de solicitudes) con reintentos automáticos.

### Día 11 — Automatización del disparo
- El envío se dispara solo al confirmar la firma del contrato (sin botón).
- Botón "Reenviar" manual solo como respaldo, visible en el detalle del alquiler.

### Día 12 — Salida a WhatsApp desde Kommo
- Configurar en Kommo el disparador (Salesbot/automatización) que, al llegar el contrato al lead, envía el mensaje + PDF al WhatsApp del cliente.
- Ajustar el texto del mensaje y el horario de envío.

### Día 13 — Visibilidad en el aplicativo
- En Alquileres: badge de estado de envío (Pendiente / Enviado / Error) y detalle del último intento.
- Pantalla simple de monitoreo de envíos con reintento manual.

### Día 14 — Pruebas end-to-end
- Casos: contrato de 1 disfraz, contrato multi-disfraz, cliente nuevo, cliente existente, celular inválido, cliente sin consentimiento de datos, Kommo caído.
- Validar que el PDF llegue legible al WhatsApp real.

### Día 15 — Puesta en producción y cierre
- Activación con el equipo, guía corta de uso, monitoreo del primer día y ajustes finales.

## Consideraciones legales
- El envío por WhatsApp del contrato es parte del servicio contratado. Los mensajes comerciales adicionales solo para clientes con consentimiento "Sí autoriza" (cláusula 6 ya implementada). El flujo respetará esa marca.

## Detalles técnicos
- Almacenamiento: bucket privado + URLs firmadas de corta duración; el PDF se sube desde el cliente tras generarlo o se regenera en función servidor si se prefiere una sola fuente.
- Funciones nuevas: `kommo-sync-lead` (buscar/crear contacto+lead) y `kommo-send-contrato` (subir archivo, adjuntar nota, actualizar campos), ambas con validación de sesión, Zod y reintentos.
- Cola con reintentos exponenciales y job programado para reprocesar fallos.
- Todos los tokens quedan como secretos del backend; nada de credenciales en el navegador.

## Riesgos
- Ventana de 24h de WhatsApp: si el cliente no escribió recientemente, puede requerirse plantilla aprobada. Se valida el día 12.
- Números mal cargados generan errores de entrega: se agrega validación de formato de celular al registrar clientes.
