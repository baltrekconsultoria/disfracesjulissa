# Plan de entregables comerciales — Disfraces Julissa
Fecha: 2026-12-07. Estado: propuesta para aprobación funcional y técnica; no autoriza despliegues.

## Línea base y límites
Producción: Lovable Cloud, workspace Pro, 400 créditos disponibles según responsable; exportación ZIP del 07/12 como referencia. GitHub main observado en auditoría inicial: 79b53b78ae24cba687a3a5cb576dd370a4cb7008. No se ha certificado equivalencia exacta con producción, esquema remoto, funciones desplegadas ni configuración efectiva. Auditoría estática preliminar; no equivale a QA integral. PR #5 abierto en borrador, 49 archivos y 26 commits al momento de la auditoría; PR #1/#2 inbound siguen pendientes. No mezclar esos cambios con alcance comercial ni modificar flujos operativos.

## Backlog y criterios de aceptación
| ID | Entregable | Cierre inicial | Estado preliminar | Alcance propuesto | Aceptación |
|---|---|---|---|---|---|
| 2 | Registro de cumpleaños | 27/11 | Backend parcial PR #5, sin merge ni prueba integral acreditada | Captura DD/MM tras devolución, vínculo inequívoco cliente/contacto, validación, deduplicación, consentimiento separado, manejo de errores, consulta/edición autorizada | Respuesta ficticia en Kommo llega al cliente correcto; fecha inválida y replay no corrompen datos; consentimiento auditable |
| 3 | Descuento automático de cumpleaños | 04/12 | Sin implementación específica identificada | Configurar importe/porcentaje, vigencia, elegibilidad, aplicación al alquiler, registro y consumo atómico del beneficio | Descuento correcto, vencidos rechazados, sin doble consumo, total contractual coherente |
| 1 | Clasificación de clientes | 02/12 | Base de clientes e historial reutilizable, sin segmentación comercial identificada | Definir segmentos, métricas de operaciones válidas, reglas de recálculo, filtros y eventual sincronización Kommo | Clasificación reproducible, actualización tras operaciones, casos límite verificados |
| 4 | Módulo de clientes y promociones | 11/12 | Gestión operativa existente; módulo comercial no identificado | Listado, ficha, historial, segmento, cumpleaños, consentimiento, beneficios y administración de promociones con permisos | Usuario autorizado consulta y configura; usuarios sin permiso no acceden; no duplica clientes |
| 5 | Campañas promocionales segmentadas | 18/12 | Infraestructura Kommo existente; motor de campañas no identificado | Audiencia, previsualización, exclusión por consentimiento/baja, plantillas, aprobación, ejecución controlada, deduplicación, trazabilidad y métricas | Campaña de prueba a destinatarios ficticios, exclusiones verificadas, ningún doble envío |

Fechas originales, no nuevas promesas. Clasificación puede avanzar en paralelo con cumpleaños. Descuento depende del dato de cumpleaños; módulo integra reglas y beneficios; campañas dependen de segmentos, consentimiento y canal habilitado. Categorías VIP/frecuente/inactivo, umbrales, reglas de descuento, acumulación, cancelaciones, vigencia y mensajes requieren aprobación del cliente.

## Bloqueo específico PR #5
Revisar docs/kommo-cumpleanos-configuracion.md, docs/kommo-cumpleanos-qa-intento.md y docs/kommo-cumpleanos-qa-postgres-integration.md en la rama feat/kommo-cumpleanos-devolucion. El protocolo de captura sigue cerrado; falta demostrar correlación UUID de intento mediante Salesbot, ejecución QA PostgreSQL aislada y chequeo Deno. No fusionar por el solo hecho de tener pruebas unitarias. Revisar inconsistencias documentales; evaluar alternativa nativa de campos temporales + lectura OAuth si widget no resulta viable. No tocar bot existente, piloto, cron ni Leads reales.

## Estrategia propuesta: híbrida, una sola implementación por cambio
GitHub/Codex para reglas, pruebas unitarias, SQL/RLS, revisión y control de versiones; Lovable para UX, integración con su Cloud y publicación autorizada. No pedir a Lovable reconstruir desde un prompt código ya aprobado: transferir el cambio exacto mediante el mecanismo de sincronización compatible, y usar prompts acotados para adaptación o tareas no implementadas. Verificar rama vinculada, sincronización y permisos antes de tocar main. QA con base separada y datos sintéticos; una rama o preview no garantiza aislamiento de datos. Si no hay entorno aislado, usar local/CI con mocks y PostgreSQL desechable; no hacer pruebas de escritura en producción.

## Puertas de control
1. Conciliar ZIP, commit actual, esquema y estado de despliegue; respaldo independiente de BD, plan de rollback; identificar responsables.
2. Aprobar reglas funcionales y contratos de datos; una rama/PR por alcance, migraciones aditivas, flags apagados por defecto.
3. Probar build, regresión alquileres/devoluciones/contratos, unitarias, integración SQL/RLS, idempotencia y concurrencia; QA Kommo con cuenta o Leads ficticios autorizados sin mensajes a clientes reales.
4. Revisar diff y evidencias; aprobar merge explícitamente. Coordinar cambios Lovable/GitHub evitando ediciones simultáneas.
5. Validar migraciones y funciones en entorno objetivo; publicar frontend de forma controlada; habilitar por fases y monitorear. Ante fallos, apagar flags y ejecutar rollback aprobado; no revertir datos a ciegas.
6. Validación cliente y evidencia de aceptación por entregable.

## Créditos
400 créditos declarados, no verificados. Presupuesto interno orientativo, no cotización: 40 diagnóstico/QA Lovable, 60 cumpleaños, 40 clasificación, 55 descuentos, 75 módulo, 50 campañas, 80 reserva. Recalibrar con consumo real del primer piloto. Priorizar pruebas y lógica fuera de Lovable para evitar prompts repetitivos. No hay garantía de suficiencia; créditos de desarrollo no equivalen a costos de hosting, mensajería o servicios externos.

## Referencias
- https://github.com/baltrekconsultoria/disfracesjulissa/pull/5
- https://github.com/baltrekconsultoria/disfracesjulissa/pull/1
- https://github.com/baltrekconsultoria/disfracesjulissa/pull/2

Documento de planificación; no autoriza cambios de código, migraciones, publicación, envío de mensajes ni modificación de configuración productiva.
