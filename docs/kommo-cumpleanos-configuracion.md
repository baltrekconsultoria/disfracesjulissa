# Configuración pendiente: cumpleaños tras devolución

Esta rama no modifica el Salesbot activo 97050, no activa automatizaciones y no envía WhatsApp.

## Canal autenticado viable

Un Salesbot estándar no puede enviar una cabecera HTTP secreta. El mecanismo aprobado es un widget privado de Kommo que use widget_request: Kommo envía en el cuerpo un JWT firmado con Lead, cuenta y widget. La función valida HS256, firma, cuenta, subdominio, client_uid, tipo de entidad e ID de Lead. No acepta secretos en URLs ni IDs afirmados sólo por el Salesbot.

Requiere plan Advanced o superior y una integración/widget privado instalado. Sin ello, el flujo queda bloqueado hasta implementar un relay autenticado que valide un origen verificable; no debe reintroducirse un secreto en URL.

## Secretos y configuración

- KOMMO_SALESBOT_WIDGET_SECRET, KOMMO_SALESBOT_WIDGET_CLIENT_UID, KOMMO_ACCOUNT_ID y KOMMO_SUBDOMAIN.
- KOMMO_CUMPLEANOS_PIPELINE_ID y KOMMO_CUMPLEANOS_DEVOLUCION_STAGE_ID, comprobados contra el Lead leído de Kommo.
- KOMMO_MARKETING_CONSENT_VERSION: debe coincidir con el consentimiento promocional vigente persistido; el valor recibido no autoriza nada.
- KOMMO_CONTACT_FIELD_CUMPLEANOS_DDMM (texto DD/MM) y KOMMO_CONTACT_FIELD_MARKETING_SUSCRITO (checkbox/booleano).

## Garantías operativas

El POST contiene { token, data }, con JWT de Kommo. “No gracias” se clasifica como rechazo: queda sólo en kommo_cumpleanos_eventos y no modifica cliente_consentimientos_promocionales. Una baja explícita guarda evidencia local y deja falsa la suscripción del Contacto Kommo; si falla, el evento queda recuperable y no devuelve éxito.

La función vuelve a leer Lead, Contacto, identidad local, pipeline, etapa y consentimiento vigente. Cada message_id usa una claim con token, generación y vencimiento. Antes de un PATCH remoto se marca remote_attempted; tras una interrupción sólo se reconcilia leyendo Kommo, sin repetir ciegamente el PATCH. Un cumpleaños existente no se sobrescribe.

## Antes de despliegue

Crear y probar un widget/Salesbot nuevo, fuera del piloto 000887, con Leads ficticios. Confirmar el tipo del campo de suscripción, instalar secretos, aplicar la migración en un entorno no productivo y ejecutar la matriz de pruebas. Ninguno de esos pasos está ejecutado por esta rama.
