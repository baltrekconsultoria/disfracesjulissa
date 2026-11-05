# Devoluciones: ruta de migración para Lovable Cloud

## Ruta ejecutable única

Lovable Cloud debe ejecutar exclusivamente las migraciones que genere y registre
Drizzle en `drizzle/migrations/`. Los dos SQL de `supabase/migrations/` son la
fuente estructural revisada para la funcionalidad de devoluciones; no se deben
ejecutar por Supabase CLI, SQL Editor, CI ni otro mecanismo una vez que el SQL
equivalente de Drizzle haya sido aplicado.

La ruta PostgreSQL de Drizzle instalada en este proyecto aplica las migraciones
dentro de `session.transaction(...)`. Por eso los SQL fuente no incluyen
`BEGIN/COMMIT` propios: el SQL generado debe conservar esa ejecución atómica. De
ese modo los `GRANT/REVOKE` que preceden a `ENABLE ROW LEVEL SECURITY` no son
visibles a otras sesiones antes de activar RLS. No se debe usar un ejecutor que
parta las sentencias fuera de la transacción de Drizzle.

La configuración no forma parte de esa ruta. Tras instalar y verificar ambas
migraciones estructurales, un administrador autorizado puede ejecutar una sola
vez `supabase/sql-operativo/20261104_configuracion_devoluciones_autorizada.sql`
como acción de datos. El script rechaza valores existentes habilitados o distintos
de los esperados, conserva ambos controles en `habilitado=false` y no crea cron.

## Reconciliación de cambios que Lovable genere en `main`

1. En `main`, dejar que Lovable genere el SQL de Drizzle equivalente a los dos
   SQL estructurales, incluidos tablas, índices, RLS, políticas, triggers,
   funciones y permisos. No añadir ni modificar manualmente
   `drizzle/migrations/meta/_journal.json` ni snapshots administrados por Drizzle.
2. Verificar el SQL generado contra los dos archivos fuente de
   `supabase/migrations/`: cuatro tablas, siete funciones, permisos/RLS/políticas
   y ausencia de `INSERT` de las dos claves o creación de cron.
3. Aplicar solamente la ruta Drizzle de Lovable en una base descartable y ejecutar
   la verificación. No aplicar el árbol `supabase/migrations/` al mismo destino:
   produciría una segunda aplicación de objetos equivalentes.
4. Cuando Lovable confirme sus archivos generados en `main`, traer ese commit a
   esta rama mediante merge o rebase autorizado y resolver diferencias usando
   los SQL fuente como especificación. Conservar los archivos generados por
   Lovable, su journal y snapshots tal como fueron producidos; no inventar
   entradas ni renumerar migraciones.
5. Repetir `git diff --check`, la prueba descartable y el build. Sólo después de
   esa reconciliación se puede registrar el resultado en el PR #3.

La activación futura del scheduler/cron sigue siendo una fase separada y
autorizada: los comentarios de runbook no son SQL ejecutable y este cambio no
crea ni programa jobs.
