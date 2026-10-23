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
- [ ] Procesamiento único y auditoría del cliente: bloqueados hasta poder verificar la configuración efectiva del piloto en la función desplegada y repetir los prechecks remotos de identidad.

## FASE 2F-5F.6A
- [x] Añadir diagnóstico administrativo aislado, sin modificar procesamiento ni interruptores.
- [ ] Ejecutar suite y comprobar validaciones automáticas.
- [ ] Certificar diagnóstico desplegado y prechecks remotos de solo lectura.
- [ ] Informar GO/NO-GO; no procesar el evento.
