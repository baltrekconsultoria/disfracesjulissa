# Prueba aislada de autenticación JWT de Kommo

Preparada para Supabase QA `bjfzbpyfnwshdkmdfxcn` y el Lead `65255419`. El diagnóstico usa la firma del widget privado ya instalado. El flujo de cumpleaños v3 conserva `KOMMO_CUMPLEANOS_QA_ENABLED=false`. La función diagnóstica solo puede llamar a sus dos RPC de estado y al callback del Salesbot QA autorizado.

| Validación | Estado |
| --- | --- |
| PostgreSQL 17.11 y concurrencia | **PASS local.** Dos sesiones verificaron COMMIT, ROLLBACK, vencimiento durante la espera y protección contra el rearme. |
| Edición y persistencia del widget 0.1.6 | **PASS en Kommo, 19/11/2026.** Se guardaron y recuperaron ambos valores de entrada manual usando un marcador inerte, sin lanzar el bot. |
| PostgREST remoto | **Pendiente.** Confirmar exposición, permisos, persistencia de la RPC y latencia del acuse. |
| JWT auténtico de Kommo | **Pendiente.** Las pruebas locales usan JWT sintéticos. |
| Callback OAuth real | **Pendiente.** Confirmar el 202 de Kommo con una credencial autorizada. |
| Finalización del Salesbot | **Pendiente.** Observar la nota `QA_AUTH_OK`, el paso terminal y cero sesiones activas. |

## Contrato HTTP y credenciales

Kommo envía `POST { token, data, return_url }`. La función valida HS256 con `KOMMO_SALESBOT_WIDGET_SECRET` y exige que `account_id`, `subdomain` y `client_uid` coincidan con `KOMMO_ACCOUNT_ID`, `KOMMO_SUBDOMAIN` y `KOMMO_SALESBOT_WIDGET_CLIENT_UID`. Los claims `entity_type` y `entity_id` deben ser `leads` y `65255419`. `data` admite el propósito exacto de `probe_action`, el ID del Lead como número o cadena decimal exacta y el `contact_id` que pueda resolver Kommo. El receptor tolera la omisión de ese último dato e ignora su valor. Rechaza claves adicionales en el sobre y en `data`. Los claims temporales se comprueban si existen. Kommo exige el acuse HTTP 200 en dos segundos. El presupuesto interno de 1.100 ms deja margen para red y arranque en frío. `ack_ready` mide solo el tiempo dentro del handler. [Contrato de widget_request](https://developers.kommo.com/docs/salesbot-dp#widget_request)

El callback usa exclusivamente el subdominio configurado, `salesbot`, el ID autorizado y un `continue_id` decimal positivo. Rechaza redirecciones como destino de continuación, incluidas las que devuelva Kommo. `return_url` vive en memoria durante la invocación.

```http
POST /api/v4/salesbot/<BOT_ID_QA>/continue/<CONTINUE_ID> HTTP/1.1
Host: <SUBDOMINIO>.kommo.com
Authorization: Bearer <ACCESS_TOKEN_OAUTH_DE_ADMINISTRADOR>
Content-Type: application/json
Accept: application/json

{"data":{"status":"qa_auth_ok"}}
```

La referencia indica OAuth2 de administrador y `202 Accepted`. El tutorial omite la autenticación en el ejemplo del cuerpo. Se usa la referencia de API: el código envía un Bearer, omite `execute_handlers` y no usa el helper de continuación del flujo v3. El token de acceso se aprovisionará, si se autoriza el lanzamiento, mediante el gestor de secretos del proyecto QA como `KOMMO_QA_AUTH_PROBE_CALLBACK_ACCESS_TOKEN`. Usar un token vigente autorizado para esta cuenta y operación, de la menor vigencia y alcance disponibles. El operador lo carga fuera de chat, Git y el widget. La función no intercambia ni refresca tokens, y tampoco recurre a `KOMMO_ACCESS_TOKEN`. [Referencia de continuación](https://developers.kommo.com/reference/salesbot-widget-block-execution-confirmation) · [OAuth2 de Kommo](https://developers.kommo.com/docs/oauth-20) · [Secretos de Edge Functions](https://supabase.com/docs/guides/functions/secrets)

## Estado y evidencia

- El SQL está en [`supabase/sql-pendiente`](../supabase/sql-pendiente/20261119_kommo_qa_auth_probe.sql), fuera de las migraciones compartidas. Crea una tabla en un esquema que debe quedar fuera de la Data API. Tiene RLS y revoca el acceso de `PUBLIC`, `anon` y `authenticated`. Las dos RPC públicas son `SECURITY INVOKER` y solo `service_role` puede ejecutarlas. El rol de servicio tiene permisos de lectura y actualización por columna, sin alta, borrado ni modificación del bot, Lead o ventana. El administrador de base de datos prepara una única fila `armed`.
- La reclamación bloquea la fila del bot autorizado con `FOR UPDATE` y comprueba la vigencia con el reloj de PostgreSQL después de adquirir el bloqueo. Solo una respuesta `200` con el booleano `true` de la RPC y recibida a tiempo permite devolver el 200 del webhook y programar el POST. Una repetición, o una fila ausente o vencida, recibe `409`. Una respuesta de la RPC perdida o inesperada devuelve `503` sin programar el callback. Antes de armar, verificar que PostgREST confirma la escritura al finalizar la transacción y que el esquema privado queda fuera de la API. El rol de servicio conserva permisos por columna para las RPC. El trigger de la tabla aplica las transiciones de una sola dirección también en SQL directo y rechaza un reclamo vencido, un rearme o la sustitución del UUID reclamado. [Bloqueos en PostgreSQL](https://www.postgresql.org/docs/17/explicit-locking.html#LOCKING-ROWS) · [Transacciones de PostgREST](https://docs.postgrest.org/en/stable/references/transactions.html#transaction-end)
- `callback_accepted` es un `202` de la API. `callback_rejected` cubre rechazos `4xx`, incluidos `401` y `404`, salvo `408` y `429`. Los errores de red, timeouts, redirecciones, `5xx` y otros `2xx` se registran como `callback_unknown`. Si la instancia se interrumpe o falla la escritura del resultado, una fila `claimed` sin resultado exige reconciliación. El callback tiene 1.500 ms y la escritura final 1.000 ms. La fila nunca se libera automáticamente y no hay reintento del POST.
- Se registran solo bot y Lead autorizados, UUID diagnóstico, tiempos y códigos. Los logs de aplicación excluyen el JWT, secretos, cuerpo, teléfonos, `contact_id` y URL. Antes de habilitar, verificar también que cualquier recolección de trazas del proyecto excluya cuerpos, credenciales y destinos sensibles de salida.

| Evidencia de la ejecución | Qué acredita |
| --- | --- |
| `ack_ready`, HTTP 200 y fila reclamada | La función aceptó el JWT y confirmó el reclamo. |
| `callback_accepted` con HTTP 202 | Kommo aceptó la solicitud de continuación. |
| Una nota nueva `QA_AUTH_OK` en el Lead de prueba | El Salesbot alcanzó la salida de éxito posterior al callback. |
| Paso **Detener bot** alcanzado y cero sesiones activas | El Salesbot terminó. Si el paso terminal no es observable, el resultado completo queda inconcluso. |

La tabla diagnóstica conserva el resultado HTTP del callback. La evidencia de continuación y finalización se obtiene en Kommo.

## Preparación del Salesbot manual

El Salesbot QA **DJ - QA AUTH JWT - MANUAL** (`207831`) usa el widget `0.1.6` (ZIP v7) en la integración privada `1298476`. Tras comprobar la persistencia con `QA_PERSISTENCE_CHECK`, el código guardado muestra `widget_source_code = probe_action` y `probe_url`, `enable_request` y `value_manual` vacíos. Las tres salidas están conectadas. La condición inicial compara `{{lead.cf.3898049}}` con `DJ_QA_AUTH_207831` y la nota `QA_AUTH_OK` usa `element_type: 2` (Lead). No se observaron disparadores automáticos y la comprobación se hizo sin lanzamiento.

1. Antes de un lanzamiento autorizado, comprobar que el marcador de la condición inicial limita la entrada al Lead `65255419`, que existe una única sesión elegible y que no hay disparadores ni integraciones que puedan reaccionar a la nota. Limitar el lanzamiento a un administrador, una vez y desde la ficha de ese Lead. El único cambio visible permitido es la nota de éxito del paso 3. El flujo excluye mensajes, tareas, escrituras de campos, cambios de etapa, otros bots y acciones sobre conversaciones. [Configuración de disparadores](https://support.kommo.com/docs/configure-your-salesbot-triggers) · [Finalización del bot](https://support.kommo.com/docs/create-a-salesbot-in-kommo)
2. La rama activa de `probe_action` añade un salto posterior al webhook. Su condición exige `{{json.status}} = qa_auth_ok` y `{{lead.id}} = 65255419`. Emite `qa_auth_ok` si ambas coinciden y `qa_auth_fail` si no coinciden. `probe_ready` sigue siendo la rama inactiva. Solo en una fase autorizada, configurar la URL exacta `https://bjfzbpyfnwshdkmdfxcn.supabase.co/functions/v1/kommo-cumpleanos-qa-auth-probe` en `probe_url` y `ENABLE_QA_AUTH_PROBE` en `enable_request`. Excluir `qa_capture_attempt`. [SDK de Salesbot](https://developers.kommo.com/docs/salesbot-sdk)
3. Enlazar solo `qa_auth_ok` a **Añadir nota**, seleccionar **Lead** como entidad y usar exactamente `QA_AUTH_OK`. Enlazar la nota a **Detener bot**. Enlazar `qa_auth_fail` directamente a **Detener bot** y usar su salida diferenciada como marcador de fallo. Enlazar `probe_ready` a otra salida directa de detención. Un rechazo HTTP o timeout puede dejar el widget a la espera, así que la falta del marcador de fallo es inconclusa. Comprobar la nota nueva y el paso de detención en la analítica o historial disponible para la única ejecución. [Acción Añadir nota](https://support.kommo.com/docs/salesbot-overview#all-available-actions) · [Analítica por pasos](https://support.kommo.com/docs/track-salesbot-analytics)
4. Acordar antes del lanzamiento cómo detener la sesión exacta. Usar el control de detención en la ficha, si está disponible. La alternativa documentada es que un administrador ejecute `POST /api/v4/bots/<BOT_ID_QA>/stop` con OAuth y `{"entity_id":65255419,"entity_type":"leads"}`. El `202` indica que se creó la tarea. Confirmar por separado la desaparición de la sesión y conservar `inconcluso` si se necesitó detenerla. La función diagnóstica no llama a `stop`. [Detener un Salesbot](https://developers.kommo.com/reference/stop-salesbot)

## Procedimiento futuro, sujeto a autorización

1. Resolver las condiciones anteriores del bot y del token. Kommo no documenta un vínculo firmado entre `return_url` y el Lead. Antes del primer reclamo, quien posea un JWT válido de ese Lead podría combinarlo con otro `continue_id` del mismo bot y consumir la ventana. El destino canónico, el bot exclusivo, las comprobaciones de Lead antes del widget y después del callback, y una sola sesión elegible acotan el riesgo. Si la exclusividad o el paso terminal no se pueden verificar, mantener cerrado el ensayo completo. Queda pendiente que Kommo confirme la entrega sin conversación visible y el orden del acuse y el callback. `EdgeRuntime.waitUntil()` mantiene trabajo en segundo plano dentro de los límites de la instancia. Una caída puede dejar la fila reclamada sin resultado. [JWT de Kommo](https://developers.kommo.com/docs/salesbot-dp#jwt-validation) · [Límites del trabajo en segundo plano](https://supabase.com/docs/guides/functions/background-tasks)
2. Confirmar el destino `bjfzbpyfnwshdkmdfxcn` de forma explícita. El `project_id` del `config.toml` raíz es distinto. En una fase autorizada, revisar y aplicar solo el SQL pendiente en ese QA, sin exponer el esquema `kommo_qa_auth`. Comprobar de forma controlada la denegación a roles de cliente y que las dos RPC están disponibles para `service_role`. Sellar el build con `node scripts/stamp-build.mjs` antes de desplegar exclusivamente `kommo-cumpleanos-qa-auth-probe`, con `verify_jwt = false` solo para esa función en este despliegue. La autenticación del webhook ocurre en el handler. Conservar la función cerrada y el estado de cumpleaños v3 en cero intentos y cero auditorías. [Configuración de Edge Functions](https://supabase.com/docs/guides/functions/function-configuration)
3. Registrar las líneas base del Lead, contacto, analítica del bot, intentos y auditorías v3. Configurar `KOMMO_QA_AUTH_PROBE_BOT_ID` y el token administrativo dedicado. Tras verificar la configuración, insertar como administrador SQL una única fila `INSERT INTO kommo_qa_auth.probe (bot_id, expires_at) VALUES (<BOT_ID_QA>, clock_timestamp() + interval '5 minutes');`, habilitar `KOMMO_QA_AUTH_PROBE_ENABLED=true` solo durante la ventana y lanzar manualmente una vez en el Lead autorizado. El código exige que `SUPABASE_URL` sea la URL del QA indicado y que exista `SUPABASE_SERVICE_ROLE_KEY` para las dos RPC. Si el entorno no proporciona esa URL o la clave de servicio prevista, la prueba queda cerrada hasta revisar el contrato del entorno.
4. **PASS** requiere autenticación de Kommo y ACK en el plazo, un `202` del callback, evidencia de avance por el terminal de éxito, cero sesiones activas y ningún cambio de negocio ni de cumpleaños. Un rechazo, efecto indebido o incumplimiento de plazo es **FAIL**. Un callback aceptado sin terminal verificable o un resultado remoto incierto dejan la prueba **inconclusa**. Comparar los registros con la línea base. Cerrar la ventana, retirar el token temporal del entorno QA y conservar el diagnóstico. Si hay duda sobre una sesión, reconciliar en Kommo antes de considerar una prueba nueva. No se rearma la fila consumida.

## Verificación local

```powershell
deno check --cached-only --no-config --no-lock supabase/functions/kommo-cumpleanos-qa-auth-probe/index.ts supabase/functions/kommo-cumpleanos-qa-auth-probe/probe_test.ts
deno test --cached-only --no-config --no-lock --deny-net supabase/functions/kommo-cumpleanos-qa-auth-probe/probe_test.ts
```

Pasaron 12 casos nativos de Deno y 11 de Vitest para el widget 0.1.6. Los casos Deno usan JWT y credenciales sintéticas, un `fetch` sustituido y respuestas simuladas de las RPC. Comprueban el uso de un único callback frente a intentos concurrentes, el rechazo de replay y los únicos datos enviados a persistencia, incluida la ausencia de accesos a tablas de cumpleaños.

En PostgreSQL 17.11 local y aislado, el SQL se instaló con su propio COMMIT, sin ajustes de compatibilidad. Dos conexiones independientes, PIDs `25912` y `37428`, compitieron bajo `READ COMMITTED`. Una tercera sesión observó el bloqueo con `pg_blocking_pids` y leyó el estado después de cada transacción.

| Prueba | Evidencia confirmada después de finalizar las transacciones |
| --- | --- |
| Reclamo concurrente con COMMIT | A obtuvo `true`. B esperó a A y obtuvo `false`. Persistió una fila `claimed` con el UUID de A. |
| Reclamo concurrente con ROLLBACK | A revirtió su reclamo. B obtuvo `true` después del desbloqueo y persistió como único titular al confirmar. |
| Vencimiento durante el bloqueo | B estaba bloqueada antes del vencimiento. Se liberó el bloqueo después del vencimiento, con COMMIT y con ROLLBACK en pruebas separadas. En ambas, B obtuvo `false` y la fila vencida seguía `armed` sin UUID. |
| Resultado incierto y replay | Al revertir la escritura del resultado, persistió `claimed`. Al confirmarla, persistió `callback_unknown`. La RPC rechazó el mismo UUID, otro UUID y el intento de sustituir el resultado. |
| Permisos y rearme | `PUBLIC`, `anon` y `authenticated` recibieron `42501` al intentar acceder a la tabla o ejecutar las RPC. `service_role` no pudo modificar la ventana. Antes de la corrección podía rearmar la fila por SQL directo. Con el trigger, el rearme se rechazó con `23514`. |
| Limpieza | Después de confirmar la limpieza se comprobó que el esquema, ambas RPC y los roles de prueba ya no existían. Se detuvo y eliminó el clúster temporal. |

La prueba con Kommo y el cierre del Salesbot requieren una fase autorizada.

La investigación de los lanzamientos previos tiene su [propio procedimiento de solo lectura](kommo-salesbot-lanzamientos-historicos.md).
