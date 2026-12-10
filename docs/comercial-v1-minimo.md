# Comercial V1 mínimo: candidata para revisión

Base: `main` `3da008fa0ea849e38f90c029d31826a407095ba2`. El PR #12 y el commit `e50113e8851e936b6fad0e5065de43e2ce95c859` permanecen intactos como paquete independiente de integridad operativa. La separación evita introducir la RPC nueva de borrado que puede borrar un envío ya reclamado; no elimina ni corrige el riesgo preexistente del borrado por llamadas independientes de main.

## Inventario

Se recuperan cuatro migraciones, en orden: `20261207231553_comercial_cumpleanos_1a.sql`, `20261208165859_asegurar_cumpleanos_1a.sql`, `20261208210257_metricas_comerciales_integracion.sql` y `20261208211122_cumpleanos_revision_obligatoria.sql`. Añaden tabla de cumpleaños con `ON DELETE CASCADE`, RLS y RPC con revisión; métricas calculadas de lectura; no introducen consentimiento ni cambios a las tablas de contratos, alquileres, pagos o envíos. Los imports y los tipos, pantalla, ruta y navegación proceden de la candidata anterior. El workflow y pruebas se adaptan a este paquete; el replay histórico usa una base desechable, sin red, con cron desactivado, fixtures y sustituciones documentadas.

No se incorporan `admin_gestionar_cliente`, cambios a `admin-delete-cliente`, trabajadores Kommo, consentimiento experimental, descuentos ni campañas. Las métricas leen los datos existentes y la RPC de cumpleaños sólo escribe su tabla, protegida por rol administrador y revisión. La FK de cumpleaños introduce una relación y puede hacer esperar a una escritura concurrente durante el borrado; la operación debe fallar si el cliente desaparece. La comparación SQL ejecuta secuencialmente las sentencias equivalentes al handler de main antes y después de las migraciones; no ejecuta ese handler HTTP ni demuestra atomicidad del borrado original.

## Decisión y QA

**Pendiente:** revisar los cinco jobs y sus artefactos en el commit exacto; clasificar la auditoría de vulnerabilidades. En [Actions 48594664967](https://github.com/baltrekconsultoria/disfracesjulissa/actions/runs/48594664967) el replay comparativo completó los casos de borrado antes y después y el primer análisis npm encontró 33 entradas: 3 críticas, 15 altas, 14 moderadas y 1 baja. Las cifras no distinguen aún si afectan al runtime. La aprobación de CI no valida la paridad con Lovable Cloud ni constituye autorización de despliegue. `npm audit` consulta únicamente el registro público, sin secretos ni conexiones a servicios productivos; el informe se adjunta como artefacto y las vulnerabilidades no se ocultan en el log.

La protección duradera de envíos reclamados y resultados externos inciertos queda como paquete separado: identidad estable, estados y correlación conservados, reconciliación manual de resultado incierto, idempotencia y coordinación con la versión vigente del trabajador. No se determina aquí una nueva política de retención; no se deben reintentar efectos inciertos de forma automática.

## Integración posterior, sólo con autorización

1. Con revisión técnica favorable y autorización, fusionar el PR mínimo a `main` y confirmar que Lovable sincronizó el commit correcto.
2. Contrastar el historial de migraciones y permisos existentes; aplicar exclusivamente las cuatro migraciones nuevas en el orden indicado. Nunca reproducir históricas en producción. No desplegar la función de borrado ni modificar workers.
3. Verificar RPC y RLS antes de publicar el frontend sincronizado; comprobar que el frontend publicado anterior permanece compatible durante la transición.
4. Publicar con autorización y ejecutar pruebas controladas Baltrek: acceso de administrador y denegación, cliente ficticio, búsqueda, historial, fecha 29/02, conflicto de revisión e importes; evitar comunicaciones y transacciones reales. El responsable decidirá luego la autorización operativa por correo.
5. Ante errores, detener el uso del módulo, conservar evidencia y coordinar recuperación selectiva con el responsable. Revertir frontend no revierte cambios de base ni efectos externos; no borrar datos en bloque. El respaldo es responsabilidad del responsable del proyecto.

### Prompt propuesto para Lovable

> Después de la aprobación y fusión del PR mínimo a `main`, utiliza el commit sincronizado de GitHub sin reconstruir la funcionalidad. Verifica el commit y la compatibilidad del esquema y permisos. Con autorización expresa, aplica sólo las cuatro migraciones identificadas en `docs/comercial-v1-minimo.md` en orden; no repitas migraciones históricas ni despliegues la función de borrado. Verifica las RPC y permisos, publica el frontend sincronizado y deja constancia para la validación controlada Baltrek. No actives automatizaciones, campañas ni envíes mensajes.
