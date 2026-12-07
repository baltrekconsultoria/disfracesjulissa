# QA comercial: línea base y ejecución

Línea base: `79b53b78ae24cba687a3a5cb576dd370a4cb7008` (main, consultado 2026-12-07). La ejecución y sus logs serán visibles en la pestaña Actions del PR; no hay resultado de Actions hasta que exista una ejecución completada. El flujo no despliega, no recibe secretos y no usa el proyecto Supabase vinculado.

## Resultado local observado

- Sobre main, Node 22.23.5 y npm 10.9.9: `npm ci --ignore-scripts --no-audit --no-fund` falló por incompatibilidad previa entre `package.json` y `package-lock.json` (incluye dependencias ausentes y versiones incompatibles). Por ello no pudo ejecutarse el build/test de main con su lockfile original. El workflow conserva esos fallos en la matriz `baseline`.
- En esta rama se regeneró el lockfile sin cambiar package.json; instalación limpia con scripts desactivados: exit 0, 647 paquetes. El lockfile tiene cambios extensos y puede cambiar versiones dentro de rangos existentes; requiere revisión de dependencias y no es evidencia de compatibilidad de producción.
- Con lockfile actualizado, build y Vitest locales no arrancaron: esbuild recibió «Cannot read directory … Acceso denegado» al resolver sus archivos de configuración en el sandbox Windows. No atribuir estos errores a la aplicación ni declarar pruebas aprobadas. Se requieren los resultados de Actions.
- Deno 2.9.6: `deno test --cached-only --allow-env supabase/functions/tests/kommo-process-devoluciones/index_test.ts`: 12 aprobadas, 0 fallidas. Es una prueba de handler con `fetch` simulado, sin permiso de red; no acredita comunicación con Kommo ni ejecución de scheduler real.
- Docker local: acceso al daemon denegado; migraciones, RLS y restricciones no se ejecutaron localmente. Los resultados de CI determinarán si la imagen reproduce las dependencias históricas. No se ha validado aún que esta infraestructura cubra toda la pila Supabase.

## Primera ejecución real en GitHub Actions

[Ejecución 47929224453](https://github.com/baltrekconsultoria/disfracesjulissa/actions/runs/47929224453), commit `6046c0e45683c1242382036f1774cab731107e59`: build de la rama y Edge Functions aprobados. Main no llegó a build ni tests porque falló `npm ci`. Vitest de la rama: 806 aprobadas, 9 fallidas, 2 archivos fallidos de 62: seis pruebas de `kommoValidateFase2C.test.ts` por `Unexpected dependency npm:zod@3.25.76` y tres de `kommoWizardFase2B.test.tsx` por expectativas de interfaz. No se puede establecer si son preexistentes con el lockfile original, que no instala.

La base sin datos aplicó siete migraciones y falló en `20260217183927_71b04fc7-0d8b-4064-9ae3-33f00ecbed1b.sql`: `setval` intenta establecer cero en una secuencia cuyo mínimo es uno. Ninguna comprobación posterior de esquema se ejecutó. Se añadió una segunda variante separada que introduce un disfraz totalmente ficticio antes de esa migración para descubrir bloqueos posteriores; la variante vacía se conserva fallida para no ocultar la incompatibilidad. El fixture no convierte el resultado de base vacía en aprobado.

En la [segunda ejecución](https://github.com/baltrekconsultoria/disfracesjulissa/actions/runs/47929794259), la variante con fixture perdió la conexión durante la segunda migración (`terminating connection due to administrator command`), antes de cargar el fixture. Hipótesis de infraestructura: `pg_isready` detectó el servidor temporal de inicialización que luego se reinicia. El script se ajustó para esperar además el fin de inicialización; falta verificar su siguiente ejecución.

## Seguridad y límites

`.env` está versionado y contiene variables de configuración del proyecto; `supabase/config.toml` contiene un identificador de proyecto. Tratarlos como potencialmente productivos. El workflow inyecta variables Vite sintéticas, no ejecuta `supabase link`, no usa claves ni `.env` como fuente efectiva para los valores Vite y no sirve el frontend. Build y Vitest se ejecutan en un espacio de red Linux vacío tras instalar dependencias. No se permite que estos comandos reciban credenciales.

La migración `20260819140823_dea754a4-dfc9-40a8-82bd-0627dea182dc.sql` registra un cron con URL hospedada: nunca ejecutar el conjunto en un Supabase local normal conectado a red. El script crea un contenedor propio, sin red ni puertos, fija `cron.launch_active_jobs=off`, comprueba ambas condiciones y usa `docker exec` en vez de aceptar URLs. Si la instancia no arranca, el setting no se puede verificar o una migración falla, termina con error y conserva el mensaje en Actions. El contenedor es eliminado al salir. No editar SQL histórico para que pase.

Supabase local completo se evaluó como primera opción por Auth/RLS/extensiones; su arranque aplica automáticamente migraciones, entre ellas el cron anterior. Sin aislamiento de red verificable antes de aplicar SQL, no es adecuado para esta línea base. Se propone provisionalmente una imagen de PostgreSQL de Supabase con red `none`; no equivale a Auth/Storage/Supabase local y puede fallar por objetos de plataforma faltantes. El fallo debe documentarse antes de diseñar un bootstrap que reproduzca fielmente esos objetos. No se aceptan conexiones a bases externas.

## Ejecución

En GitHub Actions, `qa-build` y `qa-unit-tests` ejecutan main fijado y la revisión actual; `qa-edge-functions` ejecuta las pruebas Deno simuladas; `qa-database` intenta las migraciones en orden y ejecuta comprobaciones de claves y RLS sólo si todas terminaron. Los fallos no se ignoran. Las ejecuciones se disparan al actualizar la rama QA y en PR a main, con `contents: read` y límites de tiempo. Los logs de cada job son la evidencia; nunca copiar secretos o datos reales a los logs.

Para reproducción local Linux con Docker: inspeccionar y comprender `scripts/qa/database.sh`, ejecutar `bash scripts/qa/database.sh` únicamente con un daemon local aislado. La imagen se descarga antes de crear el contenedor; las migraciones se ejecutan exclusivamente en el contenedor sin red, que no monta volúmenes. Para tests de Deno, cachear dependencias y luego ejecutar el comando anterior sin `--allow-net` ni `--allow-run`. Los jobs de Node requieren Linux con `sudo unshare --net`; no quitar el aislamiento para probar el frontend.

## Trabajo pendiente

No se han implementado como jobs independientes `qa-kommo-mock`, `qa-scheduled-jobs`, `qa-e2e` ni `qa-security`: el test Deno existente simula fallos, duplicados y resultados inciertos de devoluciones, pero no cubre el motor comercial ni sustituye suites específicas. Faltan fixtures comerciales sintéticos, reloj inyectable reutilizable, pruebas SQL de permisos por rol, concurrentes, integración Auth y E2E. No se ha ejecutado QA del PR #5. Primero deben resolverse el lockfile de main y la reproducción segura de migraciones; registrar los resultados reales de Actions antes de declarar fase 0B terminada.

## Ejecución posterior: contenedor inicializado

[Actions 47930560125](https://github.com/baltrekconsultoria/disfracesjulissa/actions/runs/47930560125), commit `44b7d458d89e31a9778db76e991c58ea8a5a46dd`: build de rama y Edge aprobados; línea base `npm ci`, Vitest y ambas variantes de base fallaron. La variante vacía reprodujo el error de secuencia. Con el fixture de inventario, el replay avanzó hasta `20260324211741_b146916d-aeb4-482d-8ea5-2b6bc69dcf39.sql` y se detuvo por FK `user_roles_user_id_fkey`: falta un usuario en la base aislada. No se validaron RLS ni checks finales. Investigar una estrategia de identidades sintéticas y procedencia de migraciones antes de modificar el bootstrap; no cargar identidades ni datos productivos. La ejecución fixture anterior también detectó un fallo de SIGPIPE en la espera, corregido en este commit.


## Actualización fase 0B.1

La [ejecución 47935761301](https://github.com/baltrekconsultoria/disfracesjulissa/actions/runs/47935761301) prueba el commit `2626660d6a33ca1fab8c83eebb23480876e45619`. Build actual y Edge pasan, 815 pruebas unitarias de la rama pasan, y el replay histórico adaptado junto con pruebas SQL pasa. El job de base vacía falla en el `setval(0)`; build/tests de main original fallan en `npm ci`. Esos tres fallos se mantienen visibles. El build y tests verdes emplean código de main más cambios exclusivos de QA/mocks y el lockfile reparado: no son una ejecución con el lockfile original. Las cifras y logs de jobs son la fuente de verdad.

### Dependencias

El lockfile original no representa el package.json: faltan dependencias directas y varias versiones quedan fuera de sus rangos. Regenerar desde ese lockfile con npm 10.9.9 y `--package-lock-only --ignore-scripts` produjo exactamente el lockfile actual del PR; conservó 542 rutas/versiones, cambió 29, agregó 219 y retiró 13 (conteo por ruta, incluida raíz). Inventario completo de cambios directos y transitivos: [qa-dependencias-0b1.md](qa-dependencias-0b1.md). Los cambios de versión son sensibles, especialmente Supabase, React Router y Recharts: revisión independiente requerida antes de fusionar. No se modificó package.json.

### Causas de las nueve pruebas

Seis pruebas del handler no llegaban a ejecutarse: el mapa cerrado de mocks esperaba una versión anterior del import npm de Zod; se actualizó el nombre exacto al import real, sin cambiar validación ni aserciones. Las tres pruebas del wizard no elegían la sede obligatoria agregada a la interfaz; ahora la seleccionan antes de avanzar y mantienen sus verificaciones de selección del Lead, bloqueo, identidad y creación. No se ha demostrado un defecto funcional mediante esos fallos.

### Alcance y límites del replay

El modo vacío conserva la falla de `20260217183927_71b04fc7-0d8b-4064-9ae3-33f00ecbed1b.sql`: propone `setval(0)` pese a mínimo 1. Propuesta independiente: evaluar en una migración de reparación o reconstrucción controlada el tratamiento de secuencia vacía; no editar el historial ni aplicarlo remotamente sin revisión de estado y plan de rollback.

El modo histórico adaptado inserta y retira un disfraz sintético para pasar dicha migración. La migración `20260324211741_b146916d-aeb4-482d-8ea5-2b6bc69dcf39.sql` contiene datos de una persona y un FK ligado a su identidad: no se ejecuta literalmente, se sustituye por operaciones sobre un usuario sintético. En `20260528142501_8dfffff5-b23e-4f05-a880-9e226287318d.sql` se conserva el DDL/políticas pero se omite un UPDATE dirigido a una persona. En `20260819140823_dea754a4-dfc9-40a8-82bd-0627dea182dc.sql` se omite la sección que registra cron. Los tres archivos están fijados por SHA-256 y cambios futuros fallan cerrados. Es una reproducción de esquema adaptada, no una certificación de replay literal ni de datos existentes. Los shims de Auth, Storage y Realtime son mínimos: no prueban sus servicios, versiones, gateways o configuración real de Lovable Cloud.

El script comprueba red Docker `none`, ausencia de puertos, `cron.launch_active_jobs=off` y ausencia de tareas cron; no acepta URLs externas, no usa secretos y elimina el contenedor al terminar. La prueba SQL comprueba FKs, rechazo de contrato sin cliente, RLS de cliente para usuario no privilegiado y admin, acceso denegado a configuración interna y la suite existente de contratos, alquileres, devolución, outbox e idempotencia con rollback. No sustituye una auditoría exhaustiva de todas las políticas ni una prueba end-to-end de Supabase. La protección de red de build y Vitest usa `unshare --net`; Deno corre sin permiso de red. No activar en producción.

No se han implementado jobs especializados de scheduler, campañas o E2E; son obligatorios antes de liberar dichas funcionalidades. La fase queda lista únicamente para revisión técnica del alcance mínimo, no para publicación ni para fusionar automáticamente.
