# Configuración pendiente: cumpleaños tras devolución

## Estado de seguridad (apagado por defecto)

El receptor `kommo-cumpleanos-respuesta` valida JWT, cuenta/widget/Lead y el `return_url`; inserta el evento antes de responder y no hace consultas, PATCH ni continuación HTTP a Kommo. No conserva JWT; conserva sólo un SHA-256 del JWT y cifra la capability de continuación con una clave independiente de entorno. No usa `waitUntil`.

Permanece cerrado. La documentación oficial permite `data` arbitrario y no garantiza un `message_id` firmado/estable: no se puede demostrar idempotencia ni integridad de la respuesta con ese protocolo. Una variable no sustituye esa garantía; por ello no hay worker productivo, cron ni mutación remota habilitados.

Arquitectura propuesta para QA: (1) un widget_request de **preparación** autenticado crea un UUID de intento del lado servidor para el Lead del JWT; (2) Salesbot escribe ese UUID en un campo temporal antes de preguntar; (3) al responder, Salesbot escribe texto y UUID en campos temporales; (4) un segundo webhook sólo despierta al worker; (5) éste obtiene ambos campos por API Kommo, exige coincidencia con el intento pendiente y revalida Lead/contacto/etapa/consentimiento antes de cualquier escritura. El UUID del servidor, no `message_id`, es la identidad de la captura. Sólo puede habilitarse si QA demuestra esa propagación y orden con Lead ficticio.

La capability `return_url` queda cifrada para un continuador autenticado separado. Un timeout/5xx de continuación se registra como `unknown` y no se repite automáticamente: podría haberse ejecutado. Requiere reconciliación manual.

Para QA: aplicar la migración sólo fuera de producción; cargar secretos sólo en el gestor seguro; probar con Lead/contacto ficticio autorizado; y mantener sin tocar Salesbot 97050, el piloto 000887 y el widget/bot de prueba. Lovable debe preparar el entorno QA, aplicar la migración, revisar estados de cola/reconciliación y mantener las variables de activación ausentes. Apagado: dejarlas ausentes/false. Recuperación: verificar Kommo primero; nunca repetir PATCH remoto a ciegas.

Esta rama no modifica el Salesbot activo 97050, no activa automatizaciones y no envía WhatsApp.

## Widget, JWT y respuesta rápida

El widget_request de Kommo entrega POST { token, data, return_url }. El JWT HS256 está firmado con el secreto de la integración y sus claims documentados son account_id, subdomain, entity_type, entity_id y client_uid. El receptor debe verificar firma y todos esos claims antes de usar data; contact_id, tipo de respuesta y mensaje siguen siendo datos no confiables y se vuelven a validar contra Kommo y la base local.

Kommo espera HTTP 200 en aproximadamente dos segundos. El patrón de producción pendiente es:

1. validar JWT y formato, insertar por message_id en una bandeja durable y responder 200;
2. continuar inmediatamente el Salesbot por return_url con { data: { status: 'accepted' } }; return_url se trata como capability URL: sólo HTTPS, host exacto subdomain.kommo.com, ruta oficial /api/v4/(salesbot|marketingbot)/.../continue/...; nunca se registra ni persiste;
3. un worker interno autenticado toma la bandeja y ejecuta el procesamiento fenced/idempotente. EdgeRuntime.waitUntil puede reducir latencia, pero no es el mecanismo de recuperación: la instancia puede terminar y el worker durable reintenta.

No se implementa aún ese receptor/worker separado: el handler actual no debe habilitarse, porque procesa síncronamente y bloquearía al bot. Supabase confirma que waitUntil no bloquea la respuesta, pero no amplía el límite duro de ejecución. [Tareas en segundo plano](https://supabase.com/docs/guides/functions/background-tasks)

## Dependencia de widget

Kommo documenta widget_request sólo dentro de un Widget step y el tutorial de chatbot privado exige widget instalado y plan Advanced o superior. [Salesbot](https://developers.kommo.com/docs/salesbot-dp) [Widget privado](https://developers.kommo.com/docs/private-chatbot-integration)

Si la cuenta no tiene widgets personalizados, la alternativa segura es no exponer un webhook de Salesbot: el bot nativo escribe una respuesta estructurada en un campo del Lead y un worker interno, autenticado con OAuth de Kommo, consulta el Lead y Contacto, verifica la etapa y procesa la cola. Requiere diseño/aprobación separados; no está implementada ni debe sustituirse por secretos en URL.

La evaluación de B es favorable sólo como fallback: Kommo documenta set_custom_fields con value {{message_text}} en campos de Lead o Contacto. No entrega al backend una firma, callback ni message_id estable, así que el worker debe detectar una marca de procesamiento junto al campo temporal, leer por API OAuth el Lead exacto, comprobar su Contacto principal y hacer compare-and-set remoto antes de limpiarlo. Es más barato y no depende de widget, pero añade polling, retención temporal de texto y una idempotencia menos directa. A es más segura y mantenible si el widget puede instalarse.

| Alternativa | Seguridad | Complejidad/mantenimiento | Requisito |
| --- | --- | --- | --- |
| A: widget_request | JWT firmado y return_url acotada | Menor; cola durable + worker | Widget privado compatible |
| B: campo temporal + sondeo OAuth | Sin webhook entrante; verificación remota | Mayor; polling, CAS y limpieza | Campo temporal y worker OAuth |

## Baja y consentimiento comercial

El campo de Contacto 3903510 es selector, no booleano: OPT_IN usa enum_id 3149406 y OPT_OUT enum_id 3149408. La baja escribe explícitamente value OPT_OUT y enum_id 3149408; la configuración debe fijar KOMMO_CONTACT_FIELD_MARKETING_SUSCRIPCION_ID=3903510. Confirmar estos IDs en el administrador de campos del entorno objetivo antes de desplegar.

La aceptación comercial se registra por el flujo autorizado de consentimiento, mediante una fila append-only en cliente_consentimientos_promocionales con estado aceptado, versión aprobada, fecha, origen y evidencia de mensaje/Lead/Contacto. El backend exige que la última fila sea aceptado y que coincida con KOMMO_MARKETING_CONSENT_VERSION. “No gracias” queda sólo en kommo_cumpleanos_eventos; una baja explícita agrega estado baja.

## Acceso y despliegue

Las columnas de cumpleaños quedan en clientes, sin grants nuevos. Por las políticas existentes de clientes, sólo admin y personal con permiso operativo de escritura (alquileres, inventario o recepción) pueden seleccionar la tabla completa; los usuarios de sólo lectura usan clientes_publico y no reciben estas columnas. Las dos tablas nuevas tienen RLS habilitada, PUBLIC/anon/authenticated revocados y sólo service_role tiene acceso. Si el cumpleaños debe ser más restringido que el resto de PII, habrá que moverlo a una tabla separada con RLS antes de habilitar el flujo.

Antes de cualquier despliegue: confirmar plan/widget o aprobar la alternativa OAuth, crear el worker interno, probar return_url con un Lead ficticio, confirmar selector/enum, registrar una aceptación comercial de prueba y aplicar la migración sólo en un entorno no productivo. El piloto 000887 queda excluido.
