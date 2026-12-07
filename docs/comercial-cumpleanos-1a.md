# Cumpleaños 1A — diseño y alcance

Base: `develop/comercial` en `05538558950574f48f3b8d78c05eb873f6af33d6`; [QA de integración](https://github.com/baltrekconsultoria/disfracesjulissa/actions/runs/47942292808) aprobó build, unitarias, Edge y replay histórico adaptado. [Diagnósticos separados](https://github.com/baltrekconsultoria/disfracesjulissa/actions/runs/47942293029) mantienen visibles las incompatibilidades de main y base vacía. Este paquete no configura ni invoca Kommo.

## Modelo

`cliente_cumpleanos` tiene una sola fila por `clientes.id`, día y mes obligatorios, sin año. Una fila ausente significa desconocido; ambas columnas NOT NULL impiden el par parcial y CHECK valida calendario incluyendo 29/02. Una tabla separada reduce la exposición respecto a ampliar `clientes`, que tiene otros consumidores. Lectura/escritura RLS sólo administradores, y autor forzado por política al usuario autenticado; la marca temporal la fija la base. El servicio usa la sesión y RLS como autoridad, no crea clientes ni contactos.

`cliente_consentimiento_comercial` es independiente del consentimiento contractual; añade eventos aceptado/revocado, versión y origen, actor autenticado, timestamp del servidor y UUID de evento único. RLS permite al admin leer y añadir; no concede UPDATE/DELETE. La FK RESTRICT evita borrar accidentalmente historial de consentimiento; su retención, eliminación y tratamiento legal deben decidirse antes de producción. Aún no existe regla de consentimiento vigente ni motor de campañas: el orden, desempate, evidencias y finalidades/canales requieren aprobación. El UUID evita duplicar el mismo evento: un replay con el mismo ID es rechazado, no se considera éxito silencioso.

El parser DD/MM adopta la regla de validación de `supabase/functions/_shared/cumpleanos.ts` del [PR #5](https://github.com/baltrekconsultoria/disfracesjulissa/pull/5), no su lógica de integración. Se descartan para este paquete el receptor cerrado, widget, worker/protocolo, bandeja, scripts y migraciones antiguas; su arquitectura y seguridad siguen pendientes. No se aplica la migración de columnas del PR, cuyo CHECK acepta valores parcialmente nulos en PostgreSQL.

Decisiones pendientes: acceso de otros perfiles comerciales, consentimiento y texto aprobado, identificación de propósito/canal, retención/borrado, trazabilidad de fuente, reglas para 29/02 en años no bisiestos y cambios concurrentes. La validación de fechas no decide elegibilidad ni descuentos. Antes de integración remota se requiere conciliación del esquema y permisos reales, backup, plan de rollback y autorización independiente.

## QA y límites

El job de base ejecuta migraciones en un contenedor sin red ni puertos, con cron apagado, y comprueba restricciones, integridad, RLS, repetición, consentimiento, roles y regresión de devolución existente con rollback. Auth, Storage y Realtime son shims mínimos: no validan los servicios ni la paridad con Lovable Cloud. Los resultados deben consultarse en Actions para el SHA exacto del PR; no se asume PASS por tener pruebas escritas.


## Evidencia inicial y compatibilidad

[Actions 47943529675](https://github.com/baltrekconsultoria/disfracesjulissa/actions/runs/47943529675), commit `ce4aedc7109f7a5dbd2f8fa575ffec4696a41b65`: build, 828 pruebas unitarias, 12 pruebas Edge y base adaptada con migración y regresión SQL aprobados. Los diagnósticos históricos son un workflow separado y fallan por diseño; verificar siempre el último commit del PR. La integración comercial aprobó en [Actions 47942292808](https://github.com/baltrekconsultoria/disfracesjulissa/actions/runs/47942292808). Los checks no son automáticamente obligatorios mediante protección de rama.

En el código existente React Router se usa en `src/App.tsx` y páginas de alquileres; contrastar navegación y parámetros 6→7 con [guía oficial](https://reactrouter.com/upgrading/v6). Recharts se usa en `src/components/dashboard/` y `src/components/ui/chart.tsx`; su [guía de migración 3.0](https://github.com/recharts/recharts/wiki/3.0-migration-guide) señala cambios de APIs y comportamiento de gráficos, que deben contrastarse visualmente. Supabase JS se usa desde `src/integrations/supabase/client.ts` y `src/hooks/useAuth.ts`; revisar sesiones, refresh, consultas y RLS siguiendo [changelog oficial](https://github.com/supabase/supabase-js/blob/master/CHANGELOG.md). jsPDF se usa en `ContractPDF.ts` y exportaciones; [sus releases](https://github.com/parallax/jsPDF/releases) registran correcciones de seguridad en 4.2.0/4.2.1, por lo que bajar a 4.1.0 no sería una reducción inocua. No se ha ejecutado una comparación de compatibilidad de versiones ni una auditoría de seguridad de dependencias; el lockfile sigue pendiente de revisión para producción.
