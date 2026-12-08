# Candidato comercial: alcance propuesto y puntos abiertos

## Demostración manual

La maqueta autónoma `scripts/demo/comercial-demo.html` es un archivo `file://` con datos y perfil administrador exclusivamente ficticios, sin backend. Las instrucciones de apertura y borrado de estado están en `scripts/demo/README.md`. Es una implementación independiente para demostración: no acredita el login, los permisos ni el comportamiento integrado de la aplicación. Su CSP prohíbe conexiones desde la página; desconectar el equipo cuando se requiera aislamiento completo del navegador. No usar Lovable Preview hasta confirmar un entorno aislado.

## Consentimiento y esquemas

El conjunto normal `supabase/migrations/` contiene la RPC de eliminación candidata sin referencia al consentimiento experimental. `scripts/qa/consentimiento-eventos-fixture.sql` instala el registro experimental; `scripts/qa/consentimiento-borrado-override.sql` modifica la RPC exclusivamente durante el replay experimental para preservar su historial. El replay `historical-fixture candidate` verifica ausencia de ambas tablas y RPC experimentales y la ausencia de la referencia en la función de borrado; el replay experimental ejecuta las pruebas de consentimiento. El guard de migraciones rechaza esos nombres. Ninguno de los dos modifica una base existente ni decide cómo migrar datos previos. El replay histórico usa sustituciones y no demuestra paridad con Lovable Cloud.

Si el esquema experimental se hubiese aplicado alguna vez en un entorno persistente, no aplicar esta reorganización como operación de limpieza: primero inventariar y conservar datos y migraciones registradas, definir su tratamiento con el cliente y ensayar un plan separado. No se ha verificado ese estado y no se autoriza eliminar datos.

## Borrado definitivo: alternativas para decisión

| | A. RPC con integridad y menor contención | B. Bloquear borrado definitivo temporalmente |
|---|---|---|
| Comportamiento | Mantener archivo y borrado actual; cambiar lock sólo con protección equivalente ante todos los escritores de envíos. | Archivo autorizado permanece; clientes que hoy se borran pasarían a requerir archivo o proceso aprobado. |
| Seguridad e integridad | Evitar inserciones concurrentes por número de contrato requiere una FK o protocolo compartido obligatorio, auditoría de escritores y pruebas; un advisory lock sólo en borrado es insuficiente. | Reduce el riesgo de eliminación parcial/carreras mientras esté activa, pero cambia el contrato funcional y no resuelve retención por sí solo. |
| Compatibilidad y esfuerzo | Migración y revisión de funciones, datos históricos y escritores; alto esfuerzo y prueba de rendimiento/concurrencia. | Cambio backend y manejo de respuestas en consumidores; menor esfuerzo técnico, impacto operativo y decisión explícita del cliente. |

No se activó ninguna opción nueva. Los resultados y límites del lock actual están en `docs/qa-estabilizacion-comercial-v1.md`. Persisten escenarios no probados de carreras de devolución, múltiples escritores simultáneos y deadlocks en combinaciones amplias.

## Inventario exacto para revisión selectiva

El diff de `develop/comercial` hacia `integracion/comercial-v1-qa` comprende los archivos listados por `git diff --name-only develop/comercial...integracion/comercial-v1-qa`; el PR #11 incorpora además los archivos listados en su pestaña Files changed. Esta es una propuesta, no una autorización para copiar todo el diff:

- **Candidatos condicionales de cumpleaños/borrado:** `supabase/migrations/20261207231553_comercial_cumpleanos_1a.sql`, `supabase/migrations/20261208165859_asegurar_cumpleanos_1a.sql`, `supabase/migrations/20261208192632_cliente_borrado_transaccional.sql`, `supabase/migrations/20261208211122_cumpleanos_revision_obligatoria.sql`; `supabase/functions/admin-delete-cliente/index.ts`, `supabase/functions/admin-delete-cliente/handler.ts`; `src/lib/comercial/cumpleanos.ts`, `src/lib/comercial/clienteComercial.ts` y los fragmentos pertinentes de `src/integrations/supabase/types.ts`. Revisar dependencias, permisos, integración con eliminación y política de retención antes de seleccionar.
- **Clasificación sólo tras aprobación funcional:** `supabase/migrations/20261208210257_metricas_comerciales_integracion.sql`, `src/lib/comercial/segmentos.ts`; parámetros, estados válidos y rendimiento aún necesitan revisión en un entorno representativo.
- **No incluir en primera liberación sin decisión separada:** `src/lib/comercial/promociones.ts`, simulaciones Kommo de `src/test/fixtures/kommo-1b/` y `src/test/kommo1bSimulado.test.ts`, maqueta `scripts/demo/`, fixtures SQL y controladores `scripts/qa/consentimiento-*`, `src/pages/ComercialQa.tsx`, `src/lib/comercial/qaFlag.ts` y los fragmentos de ruta/menú que los referencian. No hay autorización para descuentos, campañas o receptor Kommo.
- **QA y revisión, no migraciones productivas:** `.github/workflows/qa-comercial.yml`, `scripts/qa/`, `tests/e2e/`, pruebas `src/test/` y documentación `docs/`. Mantener las pruebas asociadas a cada cambio seleccionado; no copiar fixtures SQL al directorio de migraciones.

Secuencia propuesta: (1) revisión independiente de QA, seguridad, borrado y consentimiento; (2) confirmar separación real de bases y credenciales de un entorno temporal ajeno a producción; (3) seleccionar el paquete mínimo y regenerar tipos desde ese esquema; (4) reproducir migraciones y regresiones completas, evaluar dependencias y capturar evidencia; (5) revisión funcional y de privacidad; (6) preparar por separado cualquier publicación. No ejecutar ninguna etapa remota ni cambiar Lovable sin autorización correspondiente.

## Matriz de regresión

La evidencia verificada anterior al cambio está en `docs/qa-estabilizacion-comercial-v1.md`. Los tests de navegador usan servicios simulados; no demuestran creación integrada de alquileres multidisfraz, pagos, devoluciones, contenido PDF ni gráficos con datos operativos. Las comprobaciones SQL operan sobre PostgreSQL desechable y fixtures; no sustituyen esas regresiones de aplicación. Revisar los jobs del commit exacto antes de aprobar las dos variantes o la nueva maqueta.
