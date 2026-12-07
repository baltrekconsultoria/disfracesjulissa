# Integración comercial — línea base

La rama se origina en el commit QA `4df79682257cbdccd1e19150dc7a915675911ca3`; [Actions 47936172460](https://github.com/baltrekconsultoria/disfracesjulissa/actions/runs/47936172460) corresponde a ese SHA. Build, 815 unitarias, Edge y replay adaptado aprobaron; el workflow global falló por los diagnósticos históricos.

El workflow QA ejecuta el código actual en pushes comerciales y PR a develop/comercial; el workflow separado de diagnósticos conserva, con fallos visibles, npm ci de main original y replay vacío. La separación no configura protección de rama: un administrador debe decidir qué checks son obligatorios. La base usa contenedor sin red ni puertos, cron deshabilitado y datos sintéticos; replay con sustituciones y shims de plataforma documentados en qa-comercial-fase-0b.md. No hay deploy.

## Dependencias: evaluación previa a Lovable

El lock original no satisface package.json. El lock QA recompuesto se obtuvo desde el original sin actualizar package.json y preserva 542 rutas/versiones; cambian 29, se añaden 219 y se retiran 13. El [inventario](qa-dependencias-0b1.md) detalla cada instancia. React Router DOM 6.30.1 → 7.18.7 y Recharts 2.15.4 → 3.11.3 cruzan mayor y requieren regresión de rutas, navegación, gráficos, interacción y visualización. Supabase JS 2.96.0 → 2.120.0 requiere validar sesión, errores, consultas, RLS y compatibilidad con Lovable; jsPDF 4.1.0 → 4.2.1 requiere contrastar PDF y cláusulas. El build y Vitest prueban sólo el entorno sintético, no paridad con producción.

Se pueden evaluar fijaciones compatibles con los mínimos declarados y un lock alternativo con pruebas comparativas, sin variar package.json de producción automáticamente; capturar árbol npm, versiones, diferencias de integridad y resultados. Antes de sincronizar Lovable: confirmar rama y método de integración, entorno separado, reproducir instalación, smoke UI con fixtures, autenticación/RLS y PDF en entorno aislado, revisar changelogs y aprobación explícita. No se declara aprobado el lockfile para producción.
