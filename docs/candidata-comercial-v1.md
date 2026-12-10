# Candidata comercial v1: revisión y preparación

Base: `main` `79b53b78ae24cba687a3a5cb576dd370a4cb7008`. Estrategia acordada: [decisión de despliegue](https://github.com/baltrekconsultoria/disfracesjulissa/blob/docs/estrategia-despliegue-comercial-20261208/docs/estrategia-despliegue-comercial-2026-12-08.md). Esta rama es una propuesta para revisión; no autoriza fusionar, migrar, publicar ni usar la función.

## Contenido y orden propuesto

1. `supabase/migrations/20261207231553_comercial_cumpleanos_1a.sql`: cumpleaños sin año, RLS y fecha válida; no crea tabla de consentimiento.
2. `supabase/migrations/20261208165859_asegurar_cumpleanos_1a.sql`: revisión e identidad inmutable.
3. `supabase/migrations/20261208192632_cliente_borrado_transaccional.sql`: RPC de borrado; consulta de forma opcional una tabla de consentimiento antigua sólo si existe. Preserva archivo y verificaciones de integridad. Exige revisión del esquema real y carreras antes de autorizarla.
4. `supabase/migrations/20261208210257_metricas_comerciales_integracion.sql`: métricas contractuales y pagos; no establece segmentos.
5. `supabase/migrations/20261208211122_cumpleanos_revision_obligatoria.sql`: obliga a guardar con revisión mediante RPC.

La Edge Function modificada es `supabase/functions/admin-delete-cliente/index.ts`, con `handler.ts`. El módulo emplea `src/pages/ClientesComercial.tsx`, `src/lib/comercial/clienteComercial.ts`, `cumpleanos.ts` y `moneda.ts`, ruta en `src/App.tsx`, menú en `src/components/layout/AppSidebar.tsx` y tipos en `src/integrations/supabase/types.ts`. `src/lib/comercial/segmentos.ts` es lógica parametrizable sin activación de reglas. `src/integrations/supabase/previewAuthStorage.ts` reproduce exactamente el archivo de `main` `3da008f`. El [diff del PR #12](https://github.com/baltrekconsultoria/disfracesjulissa/pull/12/files) es el inventario exacto de archivos, incluidos QA y pruebas; no copiar `scripts/qa/` a migraciones. No se incorpora el receptor Kommo, descuentos, campañas ni las RPC experimentales de consentimiento.

Las migraciones aquí son propuestas, nunca instrucciones para volver a ejecutar las históricas. Antes de programar su aplicación, comprobar historia y esquema reales, colisiones de versiones, extensiones, grants/RLS, dependencias y existencia de tablas opcionales. No inferir equivalencia a partir del replay adaptado. El cambio de borrado y las nuevas relaciones deben revisarse como una unidad; si persiste riesgo crítico, detener la liberación.

## Dependencias y seguridad

El lock QA reparado es necesario para `npm ci`; cambia el grafo respecto a main. Inventario previo: [qa-dependencias-0b1](https://github.com/baltrekconsultoria/disfracesjulissa/blob/chore/qa-ci-comercial/docs/qa-dependencias-0b1.md). Requieren regresión explícita React Router DOM 6→7, Recharts 2→3, Supabase JS y jsPDF. Un build o Vitest aprobado no demuestra compatibilidad con Lovable. No se realizó una degradación dirigida de esas cuatro dependencias; el inventario detalla los cambios transitivos. La ruta y las RPC comerciales exigen administrador en correspondencia con los permisos implementados en cumpleaños y métricas; no hay flag de acceso Baltrek. Los usuarios autorizados pueden acceder inmediatamente al desplegar, incluso antes del correo administrativo.

La RPC mantiene los cálculos en `numeric` y entrega importes como texto decimal; la interfaz valida y formatea sin convertirlos a coma flotante. Deben aprobarse las pruebas del commit exacto y reconciliarse los importes con operaciones reales controladas. La cifra de pagos es informativa y no sustituye conciliación contable.

## Auditoría reportada el 10/12/2026

Información comunicada por el solicitante como resultado de una auditoría de sólo lectura de Lovable, no verificada directamente por esta ejecución: publicación `79b53b78ae24cba687a3a5cb576dd370a4cb7008` del 04/12/2026 16:53:02 UTC; backend `tnaivhxvihivwlwwzcyv`; tablas `clientes`, `contratos`, `alquileres`, `alquiler_pagos` y `kommo_envios` con RLS; sin `cliente_cumpleanos`, `cliente_consentimiento_comercial`, `admin_gestionar_cliente`, `guardar_cumpleanos_revision` ni `metricas_comerciales_2a`; función local de borrado por operaciones sucesivas, versión desplegada no confirmada; cron `kommo-retry-queue` activo cada 15 minutos, inbound automático y devoluciones deshabilitados; sincronización Git sin aplicación automática de migraciones, funciones o publicación. El solicitante confirma mediante evidencia visual que el repositorio está conectado, sincronizado y la rama activa es `main`. El responsable del proyecto asume el respaldo; no se solicita ninguna comprobación adicional.

Comprobado en GitHub el 10/12/2026: `main` avanzó a `3da008fa0ea849e38f90c029d31826a407095ba2`; frente a la base `79b53b7` añade un commit sobre `src/integrations/supabase/previewAuthStorage.ts`. La candidata incorpora el contenido exacto de ese archivo desde `3da008f`, sin cambiar `main`; verificar los checks del commit final, la compatibilidad de sesión y la rama efectivamente sincronizada. El commit Git no demuestra lo publicado.

La auditoría reporta React Router DOM 7.18.0, Recharts 3.9.0, Supabase JS 2.108.2 y jsPDF 4.2.1 en Lovable. El lock candidato fija 7.18.7, 3.11.3, 2.120.0 y 4.2.1, respectivamente. Son versiones instaladas reportadas, no una comparación de producción completa. Se conserva el lock reproducible sin una degradación no evaluada; validar navegación, gráficos, sesión y PDF en el paquete exacto.

## Decisión de borrado y liberación

`cliente_cumpleanos` usa `ON DELETE CASCADE` y no crea una FK restrictiva de consentimiento. Sin embargo, el código anterior de `admin-delete-cliente` borra pagos, envíos, correcciones, alquileres y contratos mediante peticiones sucesivas; un fallo posterior puede dejar datos parciales. La versión realmente desplegada no está verificada y el cron de envíos se reporta activo. Por tanto, **no se considera demostrado el desacoplamiento seguro**: se conserva la RPC transaccional y su bloqueo, sin modificar retención ni desactivar el borrado. Se añade prueba sintética de rollback y `CASCADE`; queda pendiente la revisión independiente de relaciones, concurrencia y contención respecto del backend real.

**NO-GO técnico:** la RPC borra `kommo_envios` del cliente sin verificar si un trabajador ya reclamó el envío y ejecuta una llamada externa fuera de la transacción. Esto puede eliminar la correlación y dejar un resultado remoto incierto. El bloqueo de tabla no protege las solicitudes HTTP ya iniciadas ni el rescate por timeout. Debe acordarse e implementar una protección durable frente a operaciones en curso e inciertas, con reconciliación y pruebas concurrentes, sin eliminar garantías ni cambiar unilateralmente la política de retención. Aprobar CI no resuelve este riesgo.

La prohibición de ejecutar migraciones históricas se aplica a bases productivas, remotas o persistentes; se autoriza el replay histórico adaptado en contenedores desechables y aislados de GitHub Actions, con datos sintéticos y cron desactivado. No equivale a reproducir íntegramente Lovable Cloud.

### Contención, trabajos en curso y recuperación

`admin_gestionar_cliente` toma `SHARE ROW EXCLUSIVE` sobre `kommo_envios` hasta terminar su transacción; bloquea inserciones y actualizaciones de otros clientes. `scripts/qa/contencion-*` observan esperas reales, timeout artificial de un segundo y escrituras múltiples; las pruebas de carreras, rollback y devoluciones también se ejecutan en PostgreSQL desechable. El tiempo con cinco segundos de espera artificial no predice latencia de producción ni demuestra ausencia universal de deadlocks. `scripts/qa/envio-en-curso-*` reproducen la pérdida de un registro `procesando` mientras una segunda sesión simula tiempo fuera de PostgreSQL; no hay llamada HTTP. Revisar los logs de la ejecución del commit final para conocer los resultados reales.

Si ocurre una coincidencia real, conservar identificadores y logs disponibles, detener nuevos intentos mediante el procedimiento operativo autorizado y revisar de forma controlada el resultado remoto y el historial antes de decidir la reconciliación. No reintentar automáticamente ante un resultado incierto ni asumir que un rollback SQL revierte un mensaje enviado. Si faltan registros, escalar al responsable para reconstruir y reconciliar a partir de evidencia disponible; no inventar el estado ni restaurar en bloque.

## Evidencia y alcance

La primera ejecución [48175826448](https://github.com/baltrekconsultoria/disfracesjulissa/actions/runs/48175826448) falló en `npm ci` por un lock truncado durante la transferencia; se sustituyó por el blob exacto probado del PR #11. En [48176193848](https://github.com/baltrekconsultoria/disfracesjulissa/actions/runs/48176193848) build, unitarias, Edge y ambos replays SQL aprobaron, pero falló un caso de navegador por navegación concurrente del login. La ejecución [48176718823](https://github.com/baltrekconsultoria/disfracesjulissa/actions/runs/48176718823) reveló que el usuario sin rol admin del fixture no tenía permiso de inventario para completar el login; se corrigió ese permiso sintético sin conceder acceso comercial. Consultar los cinco jobs del commit de revisión actual para el estado final.

Las pruebas comunes de cumpleaños, métricas y concurrencia se ejecutan en ambas variantes. La comprobación del esquema candidato y el borrado sin tabla opcional ocurren antes de instalar un fixture de tabla heredada; las pruebas restantes de compatibilidad emplean esa tabla sintética. Las pruebas E2E usan API y login simulados; PostgreSQL es desechable. Las regresiones integradas de alquileres multidisfraz, pagos, devoluciones, PDF y gráficos, y la paridad con Lovable siguen pendientes.

En [Actions 48587665790](https://github.com/baltrekconsultoria/disfracesjulissa/actions/runs/48587665790), commit `8e8c9adbb34836172cf6c3a8e955dce1e8ff014a`, aprobaron los cinco jobs: 845 pruebas unitarias, 10 casos de navegador con API simulada y los replays SQL de ambas variantes, incluida la prueba de rollback y `ON DELETE CASCADE` de cumpleaños. La interfaz incluye paginación de clientes y ambos historiales, búsqueda exacta por identificadores y bloqueo de selección durante un guardado. Los importes viajan como decimales de texto. [Logs SQL](https://github.com/baltrekconsultoria/disfracesjulissa/actions/runs/48587665790/artifacts/16424447217) · [reporte navegador](https://github.com/baltrekconsultoria/disfracesjulissa/actions/runs/48587665790/artifacts/16424562134). Una ejecución anterior no acredita commits posteriores.

Tras incorporar el archivo de autenticación de `main` y reforzar la prueba de selección, [Actions 48588729137](https://github.com/baltrekconsultoria/disfracesjulissa/actions/runs/48588729137) aprobó los cinco jobs sobre `c10f21bb95dd93b45a93513bfa9702e8da618ab7`: 845 unitarias, 10 casos E2E simulados y ambos replays. [Logs SQL](https://github.com/baltrekconsultoria/disfracesjulissa/actions/runs/48588729137/artifacts/16424288631) · [capturas y reporte](https://github.com/baltrekconsultoria/disfracesjulissa/actions/runs/48588729137/artifacts/16426446512). El diff del PR y sus checks muestran el commit de revisión posterior a esta documentación.

## Integración futura con Lovable — no ejecutar todavía

1. Resolver el bloqueo de envíos y revisar los cinco jobs del commit exacto. Con autorización expresa, fusionar el PR aprobado hacia `main` sin reconstruir componentes y confirmar en Lovable el commit sincronizado. La sincronización Git no acredita publicación ni aplicación de backend.
2. En ventana coordinada y con autorización, contrastar versiones de migración y objetos reales. Aplicar sólo las cinco migraciones comerciales enumeradas arriba, en ese orden, una vez cada una; nunca reproducir migraciones históricas en producción. Detener ante colisión o divergencia. Durante la transición, evitar el borrado definitivo hasta completar y comprobar conjuntamente la RPC y la Edge Function.
3. Desplegar `admin-delete-cliente` con su `handler.ts` desde el código sincronizado. Comprobar RPC, grants/RLS y compatibilidad entre frontend publicado, Edge y esquema antes de publicar el frontend. Si algo falla, detener y aplicar únicamente la recuperación autorizada, preservando transacciones ajenas; SQL no revierte efectos externos.
4. Publicar el frontend sincronizado, ejecutar las pruebas controladas Baltrek y documentar resultados. Después, el responsable podrá autorizar el uso por correo; esta revisión no envía comunicaciones.

### Prompt preparado para Lovable (uso sólo tras autorización)

> Usa el commit aprobado de `main`, sincronizado desde GitHub tras fusionar el PR #12 autorizado, como fuente de verdad; no reconstruyas componentes. Contrasta la versión sincronizada y las migraciones y permisos existentes con `docs/candidata-comercial-v1.md`. Con autorización expresa, aplica exclusivamente las cinco migraciones comerciales nuevas y en el orden documentado; no repitas las históricas. Despliega `admin-delete-cliente` desde el código sincronizado, verifica primero esquema, permisos y compatibilidad del backend con el frontend vigente y después publica el frontend. Detén la operación ante divergencias; no incorpores fixtures QA, consentimiento experimental, campañas ni reglas comerciales no aprobadas, y no actives cron ni envíes mensajes. La prueba Baltrek y la autorización operativa por correo ocurren después de publicar.

## Validación controlada posterior al despliegue autorizado

- Identificar previamente registros y contratos de prueba con un prefijo acordado; no guardar números personales ni credenciales en el repositorio. Usar sólo teléfonos propios autorizados y un inventario reservado coordinado con operaciones.
- Verificar sesiones y permisos; cliente, búsqueda, cumpleaños 29/02 y conflicto de revisión; métricas, estados, contratos multidisfraz, pagos, devoluciones, PDF y gráficos. Registrar fecha, commit, resultado y evidencia sin exponer datos personales.
- Antes de cualquier operación, revisar los automatismos activos y asegurar que ningún flujo de prueba contacte clientes reales; no activar cron, Salesbots, campañas ni WhatsApp sin autorización específica. Evitar pagos reales y conciliar los datos de prueba con reportes financieros.
- Detener ante acceso indebido, pérdida o inconsistencia de datos, importes incorrectos, duplicados, mensajes o conexiones inesperadas. Conservar evidencia, avisar al responsable y no continuar hasta resolución.
- Limpieza: inventariar registros exactos y dependencias, acordar con el responsable si archivar, anular o conservar trazas; no borrar en bloque ni tocar datos legítimos. Conciliar inventario, pagos y reportes, y documentar lo realizado.

## Roadmap

1. Cumpleaños manual y ficha comercial inicial con métricas verificadas.
2. Clasificación con criterios, fuentes y precedencias aprobadas.
3. Captura automática Kommo: correlación y seguridad verificadas; lo manual no sustituye este entregable.
4. Descuento automático de cumpleaños y aplicación transaccional a contratos, tras aprobación de reglas.
5. Campañas segmentadas, consentimiento aprobado, idempotencia y autorización de envíos.

Los cinco entregables originales siguen siendo cumpleaños, clasificación, descuentos automáticos de cumpleaños, módulo clientes/promociones y campañas segmentadas. El orden anterior permite publicar incrementos sin esperar el conjunto completo. Las reglas de segmentos, descuentos, consentimiento y campañas siguen pendientes.
