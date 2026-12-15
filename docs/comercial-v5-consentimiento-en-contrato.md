# Comercial V5 — Consentimiento comercial en la aceptación del contrato

Estado al 15/12/2026: **implementado y probado de forma aislada; APAGADO y sin instalar en producción.**
No se envió ningún mensaje, no se creó ningún contrato ni consentimiento en producción y no se modificó ninguna automatización.

## 1. Flujo actual revisado

- La firma de aceptación la toma el personal en la aplicación (tablet), en dos ventanas:
  «Firma del cliente» (reservas y contratos que llegan por Kommo) y «Contrato y entrega — el cliente se lo lleva ahora».
- No existe firma remota del cliente: la página pública del contrato solo muestra el PDF.
- La firma se guarda en el contrato; después se genera el PDF y se envía a Kommo.
- Los contratos con y sin promoción terminan en el mismo paso de firma.

## 2. Qué cambia

- Antes de la firma aparece una casilla **opcional**, separada de los términos obligatorios y **desmarcada por defecto**, con este texto:

  > Autorizo voluntariamente a Disfraces Julissa a enviarme promociones, novedades, beneficios y solicitudes de cumpleaños por WhatsApp a mi número registrado. Puedo retirar esta autorización en cualquier momento respondiendo BAJA.

- El botón de firma depende solo de la firma y de los términos; la casilla nunca lo bloquea.
- Cada vez que se abre la ventana, la casilla vuelve a estar desmarcada.
- Si el cliente la marca y la firma queda guardada, el sistema registra la autorización en el mismo historial que usan cumpleaños (V3) y campañas (V5).
- Si el registro falla, el contrato sigue su curso y el personal ve un aviso.

## 3. Qué se guarda

| Dato | Dónde |
|---|---|
| Cliente | Historial de consentimiento y evidencia de aceptación |
| Teléfono exacto, en formato internacional | Ambos |
| Fecha y hora efectiva | Historial (registro) y evidencia (firma) |
| Origen | «ACEPTACIÓN DE CONTRATO DIGITAL» |
| Contrato y referencia de la aceptación | Evidencia y texto de evidencia del historial |
| Texto exacto, versión y huella | Evidencia (copia del texto) y catálogo de versiones |
| Selección afirmativa | Evidencia: solo existe si la casilla fue marcada y la firma estaba guardada |
| Usuario que tomó la firma | Evidencia |

La evidencia y el catálogo de textos no se pueden editar ni borrar. Un texto futuro será una versión nueva; lo aceptado antes conserva su texto.

En la ficha comercial (solo administradores) aparece la lista «Autorizaciones marcadas al firmar contratos» con contrato, resultado, teléfono, versión, texto aceptado y referencia.

## 4. Reglas del servidor

| Situación | Resultado |
|---|---|
| Casilla sin marcar | No se registra nada y no se revoca nada |
| Firma no completada | Rechazado, nada escrito |
| Firma de hace más de 30 minutos o contrato histórico | Rechazado |
| Usuario distinto del que tomó la firma, inactivo o sin sesión | Rechazado |
| Texto o versión que no coinciden exactamente | Rechazado |
| Reintento, recarga, doble clic o firma repetida | Devuelve el mismo registro; sin duplicados |
| Cliente ya autorizado para ese número | Se guarda la evidencia; el historial no se duplica |
| Número con BAJA (también compartido) | No se registra; la BAJA sigue intacta |
| Teléfono cambiado después de la firma, o no válido | No se registra |
| Autorización de un teléfono anterior | No sirve para el número nuevo; hace falta marcar de nuevo |
| Cliente archivado o contrato anulado | No se registra |
| Cláusula 6 respondida NO | No se ofrece la casilla y el servidor no registra (confirmado por Kevin el 15/12/2026) |
| Revocación administrativa previa, sin BAJA | Una casilla marcada en un contrato nuevo registra una autorización nueva (confirmado por Kevin el 15/12/2026) |

La sección de autorización de QA no interviene: su versión de texto es rechazada.

## 5. Constancia en el PDF

Evaluada e incluida. Solo los contratos con autorización efectiva imprimen, bajo la nota de conformidad:

> Autorización comercial por WhatsApp: SÍ. El cliente la otorgó de forma voluntaria al firmar este contrato (texto CONTRATO-WHATSAPP-V1). Puede retirarla respondiendo BAJA.

Los contratos sin ella —todos los existentes— se imprimen exactamente igual (comprobado texto por texto y posición por posición). El PDF sigue en una hoja.

## 6. Pruebas

- **72 comprobaciones aisladas** con base de datos temporal, migraciones reales y datos sintéticos: aceptación, rechazo, abandono, idempotencia y concurrencia, cambio de teléfono, revocación, BAJA, clientes históricos, permisos, inmutabilidad, versión futura del texto, contratos con y sin descuento. `bash scripts/v5-consentimiento-contrato-pg-test/run.sh`
- Control negativo: al desactivar la regla de BAJA, el conjunto falla.
- **19 pruebas de pantalla y de lógica**: casilla desmarcada, no bloquea, no sustituye los términos, se reinicia, no se llama al servidor sin casilla o sin firma, fallos no interrumpen, PDF, ficha.
- **1.178 pruebas de la aplicación** en verde.
- Capturas con datos sintéticos de las dos ventanas y del PDF.

No comprobado: el recorrido completo en la aplicación real con sesión de personal, porque requiere instalar el registro en producción y crear un contrato real.

## 7. Decisiones confirmadas

1. Revocación previa sin BAJA: una casilla marcada en un contrato nuevo registra la nueva autorización; la revocación anterior queda en el historial. Confirmado por Kevin el 15/12/2026.

## 8. Activación (requiere autorización)

1. Instalar en producción `docs/comercial-v5/sql/10_consentimiento_contrato.sql` (dos tablas privadas y cuatro funciones; no toca datos existentes).
2. Encender el interruptor `CONSENTIMIENTO_EN_CONTRATO_HABILITADO`.
3. Publicar.
4. Supervisar el primer contrato real en el que un cliente marque la casilla.

Apagado: volver a poner el interruptor en apagado y publicar. Lo ya registrado se conserva.

## 9. Sin cambios

Contratación, descuentos, pagos, garantías, inventario, envío a Kommo, V3, V5, devoluciones y sus programaciones.
