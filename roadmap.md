# Roadmap

- [ ] Fase 2D-0: eliminar y verificar variable contractual; auditar exposición, código productivo y candidato, dependencias, claims, tests y orden seguro sin desplegar ni modificar Leads.
- [x] Fase 2C-W: campo Lead text 3904935 creado/verificado, KOMMO_FIELD_CONTRATO configurada; recuperación exacta, claims read-only ocupados, sin PATCH histórico; 542 pruebas/40 archivos, compilación automática OK; sin despliegue ni Leads reales. Informe docs/fase-2cw-referencia-contractual.md.

- [x] Fase 2C: corregir respuestas/timeout, identidad persistida, CAS, vínculo obligatorio y protección persistente entre workers; 524 pruebas en 39 archivos, compilación automática OK, sin despliegue ni operaciones reales.
- [x] Fase 2C: creación/recuperación determinista de Lead nuevo implementada localmente tras creación autorizada de referencia 2C-W; no habilitada en producción.
- [ ] Fase 2C: revisión de funciones productivas/colas históricas y validación operativa de concurrencia/recuperación. Bloqueo: autorización posterior para QA real/despliegue; nueva variable ya configurada, antigua escritura PATCH debe revisarse antes de habilitar envíos; comprobaciones locales con dobles, sin mutaciones productivas de Leads.

- [x] Fase 2B: resolvedor seguro de Contactos, detección anticipada y selección obligatoria de Leads; 483 pruebas locales aprobadas, compilación OK, sin llamadas reales a Kommo, sin despliegue/publicación.

- [x] Fase 1J-C: contrato QA 000626 creado (un alquiler), anulado mediante flujo oficial; DJ-001067 disponible, teléfono temporal retirado del contacto y cliente QA, original conservado; auditorías verificadas, cero envíos QA y alta OFF.

- [x] Fase 1I-B: siete mappings validados con evento QA f88a763b-2fae-4fbd-a754-e903719efd0f (procesado, 1 intento); identidad conservada, solo teléfono faltante; alta OFF, sin movimiento de etapa ni conversión/contratos.

- [x] Crear cabecera contractual inmutable y garantías de base de datos
- [x] Ejecutar y verificar backfill histórico trazable
- [x] Adaptar creación, listado, detalle, firma, recepción, traslados y PDF a snapshots
- [x] Evitar la edición ordinaria de identidad en contratos firmados
- [x] Añadir pruebas y validar aplicación
- [x] Kommo A: autodetección de Lead abierto en el wizard
- [x] Kommo B: emparejamiento automático de cliente en prereservas
- [ ] Kommo C: procesamiento inbound programado (fuera de alcance por ahora)
- [x] Kommo D: adjunto idempotente y 409 de Files API sin reintento infinito
- [ ] Kommo E: plantillas WhatsApp (fuera de alcance; solo documentado el contrato de campos)
- [x] Kommo: desplegar las 7 funciones afectadas y publicar la app (2026-10-10)
- [x] Congelar el único envío elegible (000517) antes de publicar; reactivable con reintentable=true
- [ ] Kommo: webhook, etapa "Datos del cliente" y campos personalizados (espera configuración en Kommo)
- [x] Ajuste masivo de precios por % a todo el inventario (solo admin, sin redondeo ni límite, historial y deshacer)
