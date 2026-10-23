# Roadmap — FASE 2F-5A (completada)

- [x] Verificación técnica: 662 pruebas, typecheck, build
- [x] Release en funciones Kommo + cron activo + inbound apagado
- [x] Alcance de publicación: 9 archivos esperados, sin cambios desconocidos
- [x] Validación visual: selector teléfonos, paginación, estados Kommo
- [x] Decisión: GO
- [x] Publicación controlada (una sola vez)
- [x] Verificación post-publicación en URL pública
- [x] Informe final entregado

## FASE 2F-5F.6 — detenida
- [x] Confirmar evento pendiente con cero intentos, sesión admin autorizada y release esperado.
- [x] Confirmar ausencia de cliente por Contact ID, prerreserva y contratos para el Lead; cron solo de salida.
- [x] Apagar ambos interruptores mediante recreación explícita en false, sin ejecutar procesador.
- [ ] Procesamiento único y auditoría del cliente: bloqueados por discrepancia de propagación de configuración en 2F-5F.6B; piloto restaurado y certificado apagado, requiere revisión autorizada.

## FASE 2F-5F.6A
- [x] Añadir diagnóstico administrativo aislado, sin modificar procesamiento ni interruptores.
- [x] Ejecutar suite: 692 pruebas; compilación automática sin errores (typecheck independiente no ejecutado por restricción del entorno).
- [x] Certificar diagnóstico desplegado: OFF/OFF, Lead coincide, procesamiento piloto no permitido; visitante rechazado.
- [x] Prechecks GET Kommo: embudo/etapa/principal correctos, CE válido con ceros, teléfono válido; cero coincidencias exactas activas y cero contratos/prereservas.
- [x] GO para solicitar nueva autorización de procesamiento; evento intacto, no procesado.

## FASE 2F-5F.6B — detenida
- [x] Prechecks finales de identidad, evento, sesión, contratos y cron.
- [x] Intentar encender solo aislamiento; diagnóstico real siguió apagado: detener antes de activar alta o POST.
- [x] Restaurar piloto en false y certificar diagnóstico final OFF/OFF.
- [x] Auditar: evento pendiente con cero intentos; cero clientes, prerreservas, alquileres y envíos asociados; cron intacto.
- [ ] Resolver propagación de configuración: necesita autorización posterior para diagnóstico puntual; no desplegar ni reintentar esta fase.

## FASE 2F-5F.6D — completada
- [x] Actualización de secretos certificada vía formulario seguro (ON/OFF reconocidos al instante).

## FASE 2F-5F.6E — NO-GO
- [x] Diagnóstico tras update manual del usuario: piloto seguía apagado; NO-GO sin corrección automática.

## FASE 2F-5F.6F — completada
- [x] Control del piloto migrado a app_internal_config (`kommo_piloto_inbound`, service-only), fail-closed, con Lead+evento exactos, caducidad, consumo CAS y revalidación antes del claim y del alta.
- [x] Diagnóstico administrativo lee el control de PostgreSQL; desplegado rc-2e-8040656c3fee-20261023T185516Z con piloto OFF verificado.
- [ ] Ejecutar el evento autorizado: requiere activación (UPDATE del registro) y autorización expresa.

## FASE 2F-5F.6G — autorizada, en curso
- [ ] Prechecks finales, diagnóstico y capacidad de apagado del registro privado.
- [ ] Activar aislamiento y luego alta exclusivamente para el Lead y UUID autorizados.
- [ ] Una sola solicitud HTTP con sesión autorizada; apagar inmediatamente ambos controles.
- [ ] Auditoría de cliente, prerreserva, consumo, duplicados y efectos secundarios; detener antes de 2F-5G.
