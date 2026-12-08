# Decisión de arquitectura y despliegue comercial — 08/12/2026

Estado: estrategia acordada por el solicitante; no constituye autorización de una liberación concreta ni aprobación de reglas comerciales.

## Decisiones
- Flujo: GitHub + Codex → cinco jobs de GitHub Actions → Lovable Cloud producción → validación controlada Baltrek → autorización operativa por correo → uso por Julissa.
- Lovable Draft deja de ser etapa obligatoria. No crear otro Supabase Cloud ni exigir un stack completo local. Mantener PostgreSQL temporal aislado, Vitest, Edge simuladas, build y Playwright actuales.
- No añadir feature flags ni bloqueos de acceso por pertenencia a Baltrek; mantener roles, RLS y permisos de negocio existentes. Los usuarios autorizados por perfil podrán ver y usar la funcionalidad desplegada. El correo es control administrativo, no técnico; existe riesgo de uso anticipado.
- Liberaciones pequeñas por funcionalidad; priorizar resultados funcionales y aprovechar los 400 créditos Lovable para integración, no duplicar infraestructura ni maquetas.
- Separar autorización de despliegue de autorización de uso. No fusionar main ni aplicar migraciones o publicar sin aprobación específica del responsable.

## Punto de partida
PR #11 en borrador, ae071653ba475355e06d0ed5afc0e6bcfad428d7; Actions 48170516242: cinco jobs aprobados, ocho casos Playwright con servicios simulados. La maqueta autónoma no valida autenticación ni persistencia real. Esquema experimental de consentimiento y override de borrado trasladados a fixtures QA. El replay adaptado no acredita paridad Cloud. El script database.sh presenta salida temprana en variante candidata antes de pruebas comunes de concurrencia y clasificación: corregir cobertura. Pendientes: regresiones integradas de alquiler multidisfraz, pagos, devolución, PDF y gráficos, revisión independiente, compatibilidad de lockfile, contención/deadlocks de kommo_envios. No asumir que los PR #5–11 están aprobados para producción.

## Próxima entrega (propuesta técnica)
Preparar una candidata mínima desde main actualizado, recuperando selectivamente cambios de PR #7, #8 y #11; no fusionar la rama experimental completa. Implementar interfaz real de clientes, cumpleaños persistentes DD/MM e historial/métricas mediante servicios existentes. Clasificación definitiva sólo tras aprobación de reglas; no habilitar promociones ni consentimiento experimental. Conservar pruebas asociadas y corregir cobertura SQL común en ambas variantes. No introducir otro ambiente como requisito. Si una regresión no puede verificarse con infraestructura actual, documentar la limitación y definir prueba controlada previa/posterior según riesgo; no trasladar fallos críticos a producción.

## Controles por liberación
- Identificar rama sincronizada y versión publicada; reconciliar esquema/migraciones y dependencias sin reejecutar migraciones históricas. Revisar grants/RLS/RPC, compatibilidad y exposición de secretos. Excluir fixtures y RPC experimentales.
- Resolver riesgo de eliminación parcial antes de introducir nuevas relaciones restrictivas; evaluar contención y contratos HTTP. No cambiar retención ni restringir borrado sin autorización específica.
- Ejecutar cinco jobs en commit exacto, revisión independiente, regresión proporcional a impacto. Si riesgo de pérdida de datos, integridad monetaria, acceso indebido o envío real no está controlado, detener paquete.
- Verificar respaldo recuperable y plan de reversión de código, esquema y corrección selectiva de datos; historial de versiones no revierte contratos ni mensajes.
- Antes de publicación, coordinar ventana y aviso de no uso con responsable del cliente. Validación Baltrek sólo con registros identificados, teléfonos propios autorizados, inventario de prueba y conciliación/exclusión de reportes, sin alterar operaciones legítimas. No introducir números personales en repo. No activar cron/campañas ni envíos reales a clientes durante pruebas; comunicaciones de prueba limitadas a destinos autorizados y verificar automatismos existentes. Estos controles de efectos externos no son feature flags de acceso.
- Registrar evidencia, incidencias, limpieza segura y aprobación por correo antes del uso operativo. Si hay incidencia, suspender pruebas y evaluar recuperación sin restaurar indiscriminadamente datos de otros usuarios.

## Secuencia propuesta
1. Registro manual cumpleaños y módulo inicial de clientes/métricas.
2. Clasificación con criterios aprobados.
3. Captura automática cumpleaños por Kommo, previa prueba de correlación real.
4. Descuentos persistentes y aplicación transaccional a contratos, reglas aprobadas.
5. Campañas segmentadas con consentimiento vigente, idempotencia y autorización de envíos.
El registro manual no cierra el alcance automático; módulo comercial se amplía incrementalmente. Orden técnico propuesto, ajustable al negocio.

Estados: desarrollo → QA aprobado → candidato revisado → despliegue autorizado → desplegado/en validación → validado → uso autorizado por correo → operativo.

Referencias: PR #11 https://github.com/baltrekconsultoria/disfracesjulissa/pull/11 ; ejecución https://github.com/baltrekconsultoria/disfracesjulissa/actions/runs/48170516242 ; plan candidato https://github.com/baltrekconsultoria/disfracesjulissa/blob/ae071653ba475355e06d0ed5afc0e6bcfad428d7/docs/plan-candidato-comercial-lovable.md .
