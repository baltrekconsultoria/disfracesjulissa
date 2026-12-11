# Comercial V5 — campañas segmentadas (simulación)

## Alcance y estado
Preparado el 11/12/2026 UTC (10/12 en Lima). No se publican cambios, aplican migraciones V5, crean contratos, activan V3/V4, programan cron ni modifican Kommo/Salesbots. Kommo sigue siendo el único emisor de WhatsApp.

## Limpieza QA autorizada
- Promoción identificada inequívocamente por nombre CUMPLEAÑOS, tipo cumpleaños, 10%, v1, vigencia 10/12–31/12/2026. Única promoción existente; cero usos de cualquier estado.
- Antes: activa, v1, 0 usos. Después: inactiva, v1, 0 usos, mismas fechas/condiciones. Actualización condicionada por ID y todos esos valores y ausencia de usos; lectura posterior confirmó el resultado. No se borró promoción ni historial.
- Cumpleaños de ALEXIS CASAS: inicialmente se preservó 10/12, revisión 2, origen manual, porque no había evidencia del valor previo. El titular confirmó después que su fecha real es **05/10** y que 10/12 fue exclusivamente temporal de QA. Se aplicó una única corrección condicionada por cliente, documento, estado activo, fecha 10/12, revisión 2 y origen manual. Lectura posterior: **05/10, revisión 3, origen manual**. Se añadió `audit_log` con antes/después y motivo; no se modificaron solicitudes, otros clientes ni el origen.
- Kevin, fichas QA, solicitudes, clientes restantes, contratos y pagos: no modificados.

## Auditoría focalizada (lecturas reales)
- V2: `clasificacion_comercial_clientes`, `_contratos_validos_comerciales` y `_categoria_comercial` son la definición existente. Exclusión y pendiente de revisión siempre bloquean campañas, aunque V4 permita promociones generales: es una restricción de audiencia, no una modificación a descuentos.
- V4: `promociones` conserva versión y condiciones; `promocion_usos` guarda beneficios consumidos. Creación transaccional permanece apagada. Una vinculación de campaña no aplica ni promete descuentos contractuales.
- 475 clientes activos y 0 archivados en esta lectura; 25 activos sin Contact ID y 28 sin Lead ID. Tener ambos IDs tampoco acredita identidad actual: requiere comprobar Contact principal, teléfono y pertenencia del Lead; no se realizaron lecturas remotas individuales.
- Solo hay aceptación de tratamiento de datos personales y snapshots contractuales. No se encontró almacenamiento de consentimiento promocional, revocación, evidencia, alcance o número autorizado. **Ningún cliente real puede habilitarse para campaña con esta información.** Cumpleaños, contrato y conversación WhatsApp no equivalen a opt-in.
- Las colas `kommo_envios` y `kommo_devolucion_outbox` tienen control de trabajadores, errores y trazabilidad; sus condiciones contractuales no deben reutilizarse como permiso de marketing. Reutilizar patrones de fencing/idempotencia, no insertar campañas en esas colas ni alterar etapas para activar envíos.
- Acceso existente a Clientes y promociones solo para administradores (`ProtectedRoute requireAdmin`); Campañas usa el mismo acceso comprobado desde roles protegidos. No se crean roles ni permisos paralelos.

## Interfaz y límites concretos
Campañas permite nombre, descripción, objetivo, segmentos V2, meses de cumpleaños, promoción existente con snapshot completo, referencia de plantilla, mensaje propuesto, fechas y programación propuesta. Todos los estados de ciclo están definidos en el modelo, pero solo **borrador** es admisible. Sin aprobación, activación o programación real.

Los borradores se conservan **solo en memoria de la sesión de pantalla**. Salir o recargar los pierde; no se usa almacenamiento local ni se escribe en producción. La persistencia compartida queda pendiente de autorización de migraciones V5, no se presenta como disponible.

Dos previsualizaciones:
1. QA sintético: 10 identidades inventadas, consentimiento explícitamente sintético, clasificación suministrada como fixture V2; filtros combinados, resumen de motivos y resultados. Sin promociones vinculadas ni filtros, 2 elegibles y 8 excluidos. Estos resultados no certifican clientes reales.
2. Cartera real: consulta solo cantidad de clientes activos mediante lectura autenticada, sin cargar nombres, documentos ni teléfonos. Muestra 0 habilitados por falta de evidencia promocional. **No es una segmentación real completa** ni demuestra verificación de identidad CRM.

El motor reutiliza V4 para elegibilidad de fixtures; no recalcula clasificación V2. La futura audiencia real debe usar V2 del servidor y la elegibilidad RPC existente, no clasificación inventada ni evaluación cliente. Colisiones por cliente, contacto o teléfono normalizado excluyen todos los involucrados, incluso si el otro está fuera del filtro. Consentimiento debe incluir evidencia y número coincidente; revocación prevalece. No se exponen identificadores personales en resultados sintéticos.

## Modelo productivo propuesto (no aplicado)
Entidades separadas por concepto/acceso:
- `campanas`: nombre, descripción, objetivo, filtros, promoción y versión/snapshot, referencia de plantilla/canal, vigencia, programación Lima, estado, revisión, creador/actualizador y fechas. Duplicar datos personales aquí no es necesario.
- `consentimientos_promocionales`: cliente, Contact y número autorizado, finalidad/canal, otorgamiento, revocación, versión del texto, fuente y referencia de evidencia verificable. Historial append-only; política de conservación y evidencia aún deben aprobarse.
- `campana_destinatarios`: campaña, cliente/Contact/teléfono normalizado, consent revision, resolución de identidad, elegibilidad y motivos, clave de idempotencia, estado del intento, token/generación y checkpoints. Índices únicos campaña+cliente, campaña+Contact, campaña+teléfono; las colisiones se rechazan, no se escoge el primero.
- `campana_eventos`: resultados append-only de intentos, aceptación, entrega acreditada, errores, incertidumbre, pausa/cancelación y operador. Referencias remotas/correlación sin duplicar innecesariamente contenido personal.

Cada tabla futura debe tener GRANT explícito, RLS y autorización administrativa en servidor; audiencia y consentimiento no se hacen públicos. Referencias de usuarios a profiles o UUID, no a auth.users. Migración y RPC requieren aprobación previa. No hay SQL ejecutable V5 preparado ni aplicado en esta etapa.

## Arquitectura de ejecución futura (no implementada)
1. Administrador aprueba versión inmutable de campaña, promoción y plantilla/canal acreditados; no puede prometer un descuento si V4 no permite aplicarlo.
2. RPC autenticada construye audiencia con V2/V4 y evidencia promocional; deduplica globalmente y congela snapshot.
3. Claim transaccional por campaña/destinatario con índices únicos, fencing token/generación y checkpoint **antes** de cualquier efecto remoto.
4. Antes de cada solicitud, revalidar consentimiento/revocación, identidad, teléfono, versión de campaña/promoción/plantilla, pausa/cancelación y capacidad contractual. Fallar cerrado.
5. Pedir a Kommo exclusivamente el mecanismo aprobado y destinatario exacto. No crear Leads ni cambiar etapas. Un 202 acredita aceptación de tarea, no mensaje enviado ni entregado.
6. Timeout/resultado ambiguo → incierto retenido; sin reintento automático ni caducidad que permita un segundo POST. Reconciliación explícita y evidencia correlacionada para resolver.
7. Pausa/cancelación frena nuevas solicitudes; no puede revocar una solicitud ya aceptada remotamente ni afirmar que detuvo un mensaje en vuelo. Registrar esa limitación.

El `RegistroSimulado` prueba reservas de clave y conteos solo en memoria. **No acredita concurrencia PostgreSQL, fencing productivo ni comportamiento real de Kommo**. No hay adaptador saliente ni botón para ejecutar campañas.

## Kommo: mecanismo soportado y brechas
Documentación oficial consultada:
- [WhatsApp templates overview](https://support.kommo.com/docs/whatsapp-templates-overview): Meta debe aprobar plantillas, clientes deben consentir, Broadcasting requiere plantilla; plan Advanced o superior y WhatsApp Business conectado.
- [Send templates with WhatsApp Business](https://support.kommo.com/docs/send-templates-with-whatsapp-business): chat, Salesbot y Broadcasting son mecanismos soportados; solo plantillas Approved; posibles cargos Meta.
- [Launch Salesbots](https://developers.kommo.com/reference/launch-salesbots): `/api/v4/bots/run` permite indicar bot y entidad Lead, devuelve 202 sin cuerpo; no selecciona por sí mismo un canal WhatsApp inequívoco ni prueba entrega.
- [Get templates](https://developers.kommo.com/reference/get-templates): lista solo plantillas de la integración consultante; lista vacía no demuestra ausencia de plantillas de otras integraciones.

`last_active` no acredita el canal correcto. El éxito manual V3 de un bot existente no certifica campañas de marketing. El endpoint sources previamente vacío tampoco permite identificar el canal de otra integración. No hay conexión Kommo disponible en el catálogo de conexiones consultado; no se conectó una nueva ni se probaron credenciales/remotos. La integración app existente se preserva.

**Pendientes:** comprobar cuenta/plan y WhatsApp Business, ID/canal emisor exacto, categoría marketing y estado vigente de plantilla, variables y destinatario, opt-in/revocación, precios/cuotas, API oficial para broadcasting o ejecución dirigida por Lead existente y evidencia webhook de entrega correlacionada. No se inventa un endpoint de campañas ni se crean Salesbots. Posible camino sencillo: Broadcasting nativo de Kommo con audiencia previamente certificada; automatización API queda NO-GO hasta acreditar selección exacta y correlación.

## Indicadores
Audiencia seleccionada/elegible/excluida y motivos solo se calculan para fixtures. Cartera real muestra conteo y bloqueo, no audiencia certificada. Aceptadas/entregadas/errores/inciertas = 0 real: no hubo ejecución. El ledger sintético distingue aceptación de entrega con evidencia. Beneficios utilizados siguen en V4; atribución a campaña no verificable sin clave contractual/correlación, no se atribuyen ventas o conversiones.

## QA y entrega
Pruebas `src/test/campanasV5.test.ts`: categorías, cumpleaños 05/10 y 29/02, fecha imposible, consentimiento ausente/revocado/sin evidencia/número distinto, identidades, números compartidos, cliente/Contact duplicados, promoción inactiva/vencida/cambio de versión, paridad de motor V4, acceso admin, fechas, borradores, pausa/cancelación, reservas concurrentes sintéticas, aceptación vs entrega, error/incertidumbre sin retry y V4 OFF. Verificación de interfaz con sesión admin: crear, filtrar, previsualizar, conservar/reabrir borrador, bloqueo de cartera real y ausencia de escrituras.

Resultado: **42/42 pruebas V5**, 60/60 con las suites focalizadas V4 y **970/970 en las 76 suites existentes**. Compilación automática `build OK`. Verificación con sesión administrativa en `/clientes-comercial`: 2 elegibles iniciales, 1 con VIP+diciembre, conservar/reabrir borrador, 475 clientes reales con 0 habilitados, recarga sin borradores persistidos, 0 escrituras de tablas y 0 errores de ejecución. Campañas y su formulario no desbordan a 390 px; la página completa conserva un desborde ajeno a Campañas, no corregido fuera de alcance. Verificados también 1104×822 px y capturas de los resultados.

No se certifican envío, persistencia compartida ni concurrencia remota. Requieren autorización adicional y evidencia Kommo. La limpieza QA quedó cerrada con la promoción inactiva y el cumpleaños real restaurado y auditado. El commit de esta entrega contiene únicamente código de simulación, pruebas y documentación; no publicación.