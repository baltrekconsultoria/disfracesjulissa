# Envío automático del contrato al WhatsApp del cliente

## Situación actual

El aplicativo ya hace casi todo el recorrido: al firmar un contrato genera el PDF, lo guarda, crea un enlace público del contrato (`/contrato/<token>`), lo escribe en el lead de Kommo (URL de reserva o URL de entrega), marca la casilla del evento correspondiente, verifica que quedó grabado y recién entonces mueve el lead de etapa. Todo eso está desplegado y funcionando.

Lo único que falta para que el cliente reciba el contrato en su WhatsApp es la última milla: que el CRM, al ver ese movimiento de etapa, dispare el mensaje. Hoy los automatismos del CRM están apagados a propósito.

## Qué se hará

### 1. Preparar los mensajes de WhatsApp (3 plantillas)

- Reserva: confirmación de reserva + enlace del contrato.
- Salida inmediata: entrega en el momento + enlace del contrato de entrega.
- Entrega posterior: aviso de entrega + enlace del contrato de entrega.

Cada mensaje lleva el nombre del cliente, el número de contrato y el enlace. Redacto las tres propuestas para que el cliente las apruebe antes de cargarlas.

### 2. Activar el envío automático en el CRM (3 automatismos)

Uno por cada caso. Cada uno se dispara por el cambio de etapa, comprueba su casilla de evento, envía el mensaje al WhatsApp del contacto del lead y marca su propia casilla de "enviado" para no repetir nunca el mismo mensaje.

Esta parte se configura dentro del CRM del cliente; yo entrego el detalle exacto de condiciones, campos y orden, y acompaño la configuración paso a paso.

### 3. Pruebas controladas antes de abrir el grifo

Con un lead de prueba y un número propio, en este orden:

1. Reserva sin entrega inmediata: llega un mensaje con el enlace correcto.
2. Entrega posterior del mismo contrato: llega el segundo mensaje, sin repetir el primero.
3. Salida inmediata: llega un solo mensaje (el de entrega), nunca dos.
4. Reintento del mismo contrato: no se envía nada duplicado.
5. Enlace recibido: abre el PDF correcto sin pedir contraseña, y un enlace inventado muestra "contrato no encontrado".

Solo después de que los cinco pasen, se activa para clientes reales.

### 4. Botón manual de respaldo en el aplicativo

En la ficha del alquiler, un botón "Enviar por WhatsApp" que abre WhatsApp con el mensaje y el enlace ya escritos, para que el operador solo pulse enviar. Sirve cuando el cliente pide el contrato otra vez o si el envío automático falla. No depende del CRM ni de aprobaciones.

## Detalles técnicos

- Campos del lead ya en uso: eventos 3901473 / 3901475 / 3901477, URLs 3902313 y 3902315. Las casillas "enviado" (3901483 / 3901485 / 3901487) las escribe solo el Salesbot; el aplicativo nunca las toca.
- Disparador de cada Salesbot: entrada a la etapa 9 (reserva) o 10 (entrega), con condición `EVENTO_x = true AND ENVIADO_x = false`; última acción del bot: marcar `ENVIADO_x = true`.
- El caso ACEPTADO con salida inmediata sigue sin marcar evento de reserva (omisión intencional para no mandar dos mensajes en la misma atención).
- El botón manual se resuelve en el frontend con un enlace `wa.me` construido desde el teléfono del cliente y el token público ya existente; sin cambios en las funciones desplegadas ni en la base de datos.
- Sin migraciones, sin secrets nuevos, sin tocar el flujo de firma.
