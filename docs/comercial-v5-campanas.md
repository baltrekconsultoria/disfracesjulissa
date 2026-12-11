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

## Continuación 11/12/2026 — UX, segmentación y almacenamiento preparado

Esta sección sustituye las limitaciones anteriores sobre pestañas, conteo real y ausencia de SQL preparado. **No se aplicaron migraciones productivas ni se publicó.**

### Disponible en vista previa
- Tres pestañas horizontales: Clasificación de cartera (entrada predeterminada sin parámetro), Promociones y Campañas. Pestaña en URL; contenidos montados para conservar cliente, búsqueda, filtros, cumpleaños, formulario de consentimiento, promoción y campaña sin guardar durante la misma visita. Recargar no conserva borradores de sesión.
- Campañas conserva las simulaciones existentes y añade duplicación, cancelación y archivo **solo en sesión** mientras el almacenamiento permanezca apagado. Ninguna de estas acciones activa o programa envíos.
- Cartera real: consulta administrativa existente `clasificacion_comercial_clientes`, que exige administrador en servidor, y cumpleaños con orden/paginación de 1000. No se crea otra regla de clasificación ni se usa la clasificación sintética. Clasificación real a fecha actual de Lima; el selector de fecha solo afecta QA sintético. Reutiliza una lectura durante 60 segundos y calcula las combinaciones de filtros sin releer por cada checkbox.
- Total activo excluye archivados; coincidencias aplican segmentos y meses; excluidos son las coincidencias con categorías excluido/pendiente; potencial = coincidencias menos excluidos. Ausencia de meses NO exige cumpleaños. El resumen no certifica elegibilidad de una promoción vinculada: esa revalidación seguirá siendo V4, no un descuento de campaña calculado en el navegador.
- Sin consentimiento almacenado y verificable, todos los potenciales figuran sin consentimiento y destinatarios habilitados = 0. **Esta proyección no está conectada todavía a evidencia futura de consentimiento o identidad CRM**; no pasa a habilitados ni siquiera al instalar solo el almacenamiento. Ausencia de evidencia no significa revocación. Consulta fallida tiene alerta y reintento, nunca números cero ficticios.

### Preparado, pendiente de autorización de migración
SQL ejecutable: `docs/comercial-v5/sql/01_campanas_consentimiento.sql`. Aplicar byte por byte mediante la herramienta de migración, únicamente después de autorización explícita; regenerar tipos si falla la actualización automática. No editar historial de migraciones.
- `campanas`: contenido completo del borrador (filtros, condiciones/snapshot de promoción, mensaje y referencias), vínculo a promoción existente, estado limitado a borrador/cancelada/archivada, revisión, usuarios y fechas.
- `campana_cambios`: antes/después append-only por trigger; no existe permiso de escritura directa desde navegador ni borrado de campañas para administradores.
- `consentimientos_promocionales`: eventos individuales append-only con cliente, teléfono autorizado, finalidad promociones, canal WhatsApp, estado otorgado/revocado, origen, referencia de evidencia, versión del texto, fecha del hecho, registrador y revisión. **Sin semillas ni asignación masiva.** La referencia debe ser revisada por un administrador; almacenar un texto no autentica por sí solo al remitente o el consentimiento.
- RPCs guardan/reabren/listan campañas y registran/consultan consentimiento; exigen usuario administrador y personal activo. RLS oculta tablas a operadores, anónimos y administradores inactivos. GRANT explícito de lectura y ejecución, ninguna escritura directa a authenticated. Índices sobre relaciones, usuarios y ordenación.
- Guardar una campaña existente exige la revisión capturada al abrir el formulario, comprobada bajo bloqueo; cancelada no vuelve a borrador, archivada no se edita. Duplicar crea otro UUID y un nuevo borrador. El servidor rechaza fechas imposibles, meses/segmentos inválidos, aprobación y programación operativa. La fecha propuesta se almacena como referencia, sin cron.
- Consentimiento bloquea sobreescritura, revisión obsoleta, número no coincidente al otorgar, evidencia vacía y fechas futuras; revocación agrega otro evento y conserva el anterior. Fecha y revisión se validan dentro de la operación, no en CHECK dependiente del tiempo.
- `ALMACEN_CAMPANAS_HABILITADO = false`: el código preparado para guardar/listar/cancelar/archivar y el registro de consentimiento no hace llamadas a esas RPCs. El formulario visible de consentimiento es preparación, con botón de registrar deshabilitado; no declara que se haya otorgado nada.

### Comprobaciones
- Suite completa: **995/995 pruebas en 79 archivos**, incluyendo 25 nuevas de segmentación, paginación, errores, almacenamiento apagado, duplicación, revisión, consentimiento y revocación. No realizan llamadas al servicio real.
- PostgreSQL efímero: `nix shell nixpkgs#postgresql_16 -c bash -c 'PGBIN=$(dirname "$(command -v initdb)") bash scripts/v5-pg-test/run.sh'`. El arnés fija host/socket, puerto y credenciales locales antes de psql; nunca hereda conexión productiva. Carga exactamente el SQL preparado con baseline sintética mínima. **26 comprobaciones** de creación, edición, recuperación, duplicación, cancelación, archivo, historial, fechas, consentimiento, revocación, RLS/permisos y ausencia de código saliente/cron. No certifica concurrencia real entre sesiones ni el despliegue productivo.
- Navegador con sesión administrativa: clasificación predeterminada, seleccionar ALEXIS CASAS sin modificar su ficha, conservar búsquedas y cumpleaños/formulario de consentimiento sin guardar, cambiar a Promociones y conservar su formulario, volver a Campañas conservando filtros y borrador; duplicar/cancelar/archivar en sesión. Recarga elimina los borradores como anuncia la interfaz.
- Lectura real en QA: 475 activos; sin filtros 475 coincidencias, 8 excluidos, 467 potenciales, 467 sin consentimiento, 0 habilitados. VIP: 2 potenciales; VIP+diciembre: 0 potenciales. Son resultados de esa lectura, no valores fijos.
- Campañas a 390px: ancho 358 y scrollWidth 358, sin desborde propio. Cero errores de navegador y cero escrituras productivas o llamadas salientes observadas. Las únicas solicitudes POST de esa comprobación son RPCs comerciales de solo lectura.
- Compilación automática posterior a la corrección: build OK. No se tocaron V3, el interruptor V4, Kommo, Salesbots, contratos ni promociones existentes.

### Pendientes y procedimiento de liberación
1. Autorizar y aplicar únicamente el SQL preparado; verificar objetos, grants, RLS y funcionamiento con roles reales. No activar cron, aprobación o canal de envío.
2. Activar solo almacenamiento; certificar en producción guardar/editar/duplicar/cancelar/archivar y recuperación tras cerrar sesión, con revisión y auditoría. **La recuperación entre sesiones no está disponible ni comprobada hoy** porque la migración productiva está prohibida en esta entrega.
3. Aprobar el procedimiento de acreditación y conservación de evidencia, y comprobar registro individual/revocación con evidencia real. No cargar consentimiento masivo ni usar cumpleaños, contratos o chat histórico.
4. Audiencia autorizada requiere conexión posterior a consentimiento vigente y verificación independiente de identidad, teléfono, duplicados y V4. Los envíos permanecen bloqueados incluso si se habilita almacenamiento.
