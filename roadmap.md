# Roadmap

- [ ] Fase 1I: validar campos sintéticos del Lead 64442011 con Contacto 78790115, alta OFF y procesar solo el evento nuevo; bloqueada en precondición: API de chats exige canal vinculado a la integración (400), ausencia de chats/WhatsApp no verificable con acceso actual.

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
