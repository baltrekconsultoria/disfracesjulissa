# Integración PostgreSQL: intentos QA de cumpleaños

Este harness no se ejecutó en este equipo: PostgreSQL local requiere credenciales y no se identificó una base desechable. No usarlo contra producción, Lovable Cloud ni una base QA compartida.

## Prerrequisitos

Crear una base PostgreSQL nueva, vacía y aislada cuyo nombre cumpla exactamente `disfracesjulissa_qa_it_<sufijo>`. El rol que ejecuta la prueba debe ser superusuario del clúster desechable o poder hacer `SET ROLE` a `anon`, `authenticated` y `service_role`.

El clúster debe contar previamente con esos tres roles, como ocurre en Supabase: `service_role` con `BYPASSRLS`, y `anon`/`authenticated` sin él. El harness no crea roles: los roles son globales al clúster y no deben ser creados accidentalmente en un servidor compartido.

El script rechaza cualquier otro nombre, una base que ya contenga `public.kommo_cumpleanos_qa_intentos` o roles incompatibles.

## Ejecución

En PowerShell, manteniendo la URL sólo en la sesión y sin imprimirla:

```powershell
$env:QA_TEST_DATABASE_URL = 'postgresql://<usuario>:<password>@<host>:<puerto>/disfracesjulissa_qa_it_local'
$env:QA_TEST_CONFIRM = 'DISFRACES_JULISSA_QA_IT'
node scripts/test-kommo-cumpleanos-qa-postgres.mjs
Remove-Item Env:QA_TEST_DATABASE_URL, Env:QA_TEST_CONFIRM
```

El script aplica la migración QA al banco desechable, valida objetos, RLS/grants, cierre, idempotencia, rollback de auditoría y concurrencia con dos conexiones. Conserva las evidencias para inspección; al finalizar, el administrador debe eliminar la base desechable completa.

## Criterio PASS

El proceso imprime `PASS: PostgreSQL QA attempt integration harness completed.` Sólo entonces registrar los resultados y eliminar la base. Cualquier excepción es FAIL y la base debe conservarse temporalmente para diagnóstico, nunca reutilizarse para QA funcional.

## Aplicación posterior en Supabase QA

No ejecutar este harness contra un proyecto QA compartido: aplica DDL y evidencia de prueba. Para Supabase QA, primero repetirlo en una base PostgreSQL temporal aislada. Después, con autorización separada, aplicar la migración mediante el proceso normal de Supabase QA y ejecutar verificaciones equivalentes de roles ya existentes; no se crean roles ni se lanzan este script en producción.
