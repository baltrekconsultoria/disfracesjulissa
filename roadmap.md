# Roadmap

- [ ] Fase 2F-4B: inventario local/remoto actual leído: seis contratos activos, ocho envíos en error sin Lead; históricos 64464127/61487715 abiertos, contacto correcto y referencia vacía, legacy sin Leads ni referencias. Cero mutaciones de negocio, ocho claims intactos. Bloqueo: sesión actual signed_out, --self no encuentra cuenta y mint administrador no permitido; requiere iniciar sesión administradora en vista previa para verificar release send/retry y ejecutar recuperaciones. No reenviar 000653 ni activar retry ni editar UI.
- [x] Fase 2F-4A: 000653 recuperado 2026-10-21 14:26:42 UTC tras precheck y compare-and-delete de exactamente sus dos claims legacy; un manual_controlado, Lead nuevo 64561079/Contact 78827949/pipeline 12309759/referencia inicial 000653, cinco alquileres y envío vinculados sin conflicto, un PDF y dos notas, checkpoints completos, fechas 28/10→31/10 con delta cero, URL HTTPS/evento RESERVA/etapa 96344683/entrada Salesbot verificados. Intentos 3→3, manual 1, reintentable=false, crm_creacion=confirmada; ocho claims restantes y otros envíos conservan huellas exactas, cron pausado/cero procesando, sin desplegar/publicar. outgoing_chat_message no observado; entrega WhatsApp no confirmada. Aviso UI auditado sin corrección.
- [x] Fase 2F-3E: precheck release/cron/filas/Contact→Lead; CAS y recuperación 000654 completados sin referencia histórica ni duplicados; 000655 adoptado, PDF y dos notas confirmados, fallo API_TEMPORARY de red antes de preparar evento/etapa. Stop-loss aplicado sin segundo intento. Intentos 2→2 / 3→3, reintentable=false; diez claims legacy idénticos, cron pausado, cero procesando, sin despliegue/publicación.
- [x] Fase 2F-3F: 000655 recuperado al único nuevo manual_controlado (22:11:11 UTC), checkpoints completos, mismo PDF y dos notas, Lead 64404041 sin backfill, intentos 3→3/manual 1→2, reintentable=false. 000649 realmente anulado a las 18:59:58 UTC, motivo HAREMOS OTRO CONTRATO; inventario liberado y luego usado por 000650. Único contrato anulado con envío en error: 000649. Cron pausado, cero procesando, diez claims y demás envíos idénticos, sin desplegar/publicar.
- [ ] Deuda de anulación: el modelo de kommo_envios no admite cancelado/anulado/ignorado y retry no excluye contratos anulados. Bloqueo: autorización para diseñar/corregir, no mutar 000649 en esta fase.
- [ ] Fase 2F-3F: discrepancia final de fechas 000655: local 21/10→23/10 UTC, CRM 1792472400→1792645200 (20/10→22/10 05:00 UTC). Envío técnicamente completado; fase detenida sin más mutaciones ni reenvíos. Bloqueo: revisión autorizada de normalización de fechas/campos y automatizaciones Kommo.
- [ ] Fase 2F-3E: continuar 000658 y 000651 ACEPTADO/RECIBI. Bloqueo: autorización posterior; 000649 requiere decisión humana sobre anulación antes de cualquier envío/creación.

- [x] Fase 2D-12: cuatro envíos 000646/000647 completados al primer intento en orden, dos PDFs únicos por Lead, etapas 95238179, identidad y referencia intactas; cron pausado toda la ventana y restaurado/verificado 20:32:52 UTC. Contadores 2→1 por reinicio existente. 000645 idéntico; sin despliegue/publicación. Informe entregado.
- [ ] Fase 2D-12: confirmar visualmente contenido/enlace y entrega de WhatsApp en chats 64443533/64478867. Bloqueo: API registra dos mensajes WABA por Lead pero no expone texto/entrega; URL_ENTREGA 000646 reemplazada por «http://...» después de los eventos salientes. No reenviar; necesita revisión humana como 000645.

- [x] Fase 2D-3: comparación sin PII, historial y búsqueda global completa del conjunto visible, checklist y contención verificada 18:55:18 UTC. Los tres NO CONFIRMABLES; Contacto 78823035 creado 18:28:23 confirmado, creación de Lead no demostrada. Cinco envíos y claims intactos; informe entregado. Revisión visual humana pendiente; ninguna adopción ni nueva creación autorizada.
- [x] Fase 2D-2: cinco envíos 000645–000647 congelados con reintentable=false y verificados no elegibles; otros 412 envíos, cron y claims intactos. GET de relaciones oficiales: un Lead de contacto 000645, uno de 000646, ninguno de 000647; ninguna referencia determinista. Informe entregado; selección humana 000646 e investigación adicional 000645/000647, sin ejecutar reparación. El filtro contacts_ids no filtra realmente la cuenta observada; corregir solo con autorización posterior.
- [x] Fase 2D-0: variable eliminada/verificada ausente; campo remoto conservado; auditoría local y lecturas reales completadas, 542/40 pruebas aprobadas. Referencia real 000644 en Lead 60255890. Dictamen requiere corrección; informe entregado sin desplegar ni modificar Leads.
- [ ] Fase 2D-0: acreditar bundles productivos exactos y timestamps de configuración/eliminación. Bloqueo: herramientas disponibles no exponen descarga de fuente desplegada ni auditoría temporal de secretos; logs observados no permiten asumir versión productiva antigua.
- [x] Fase 2C-W: campo Lead text 3904935 creado/verificado, KOMMO_FIELD_CONTRATO configurada; recuperación exacta, claims read-only ocupados, sin PATCH histórico; 542 pruebas/40 archivos, compilación automática OK; sin despliegue ni Leads reales. Informe docs/fase-2cw-referencia-contractual.md.

- [x] Fase 2C: corregir respuestas/timeout, identidad persistida, CAS, vínculo obligatorio y protección persistente entre workers; 524 pruebas en 39 archivos, compilación automática OK, sin despliegue ni operaciones reales.
- [x] Fase 2C: creación/recuperación determinista de Lead nuevo implementada localmente tras creación autorizada de referencia 2C-W; no habilitada en producción.
- [ ] Fase 2C: corregir bloqueos de identidad Lead, retención de claims y rescate/cierre de workers; validar operativamente concurrencia/recuperación. Bloqueo: autorización posterior para cambios y QA real/despliegue; variable contractual AUSENTE por contención 2D-0; no reconfigurar hasta consumidores seguros acreditados.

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

## Fase 2E — Hardening (local, sin desplegar)
- [x] Parser por modo consolidado; Contact→Leads por relación oficial; CAS Lead; reconciliación cola↔alquileres; referencia distinta = conflicto
- [x] Claims con expiración/fencing; worker fencing; checkpoints; retry manual controlado; códigos de error; observabilidad; sello de build
- [ ] Plan de despliegue (requiere autorización): sellar build → desplegar send/retry → sync/validate → process-inbound sin activar
- [ ] Deuda: revisar Salesbot que reescribe URL a «http://...» y campo 3898049

- [x] 2F-3H corrección futura de fechas (release rc-2e-d0c4e584ecf4-20261020T223121Z)
- [ ] Reparar 51 Leads históricos (espera autorización y QA aislado)
- [x] 2F-4J: defensa de anulados/mixtos/no_enviar, textos de estado, fechas de notas; release rc-2e-6e69269f18cf certificado (cron sigue pausado).
- [x] 000673 marcado no_enviar (2F-4K); botón Reintentar sin reinicio de intentos (2F-4L, rc-2e-3bfa5ffca869).
- [ ] Decidir qué hacer con 46 envíos antiguos agotados (000218–000405, 000566, 000628) y 9 congelados (000399–000564).
- [ ] Publicar frontend con los nuevos textos (pendiente de autorización).
- [x] 2F-4Z: validación internacional de teléfonos (Perú +51 predeterminado, selector de país, E.164, misma política frontend/backend); 662 pruebas, release rc-2e-1ce92a4b0a5a-20261023T143107Z desplegado en las seis funciones Kommo; cron intacto.
- [ ] Publicar frontend con el selector internacional de teléfono (pendiente de autorización).
- [ ] Revisar en Kommo el paso del Salesbot que sobrescribe la URL contractual con «http://...» (2F-4X, pendiente de verificación visual).
