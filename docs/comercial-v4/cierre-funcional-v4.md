# Comercial V4 — Informe consolidado de cierre funcional (14/12/2026)

## Dictamen
- **Núcleo transaccional: APROBADO** (aceptado por Kevin Ramos, 14/12/2026).
- **Integración Kommo del envío de reserva con descuento: OBSERVACIÓN PENDIENTE**, a validar con un Lead nuevo durante el QA general.

## 1. Núcleo transaccional aprobado (contrato 000908)
| Punto | Resultado verificado |
|---|---|
| Importes | Alquiler S/ 70.00 − descuento S/ 7.00 = total S/ 63.00 |
| Pagos | S/ 30 + S/ 33 = S/ 63, saldo S/ 0 |
| Garantía | DNI registrada, sin descuento |
| Firmas | ACEPTADO y RECIBÍ correctas |
| PDF | Ambos PDF en Kommo corresponden al 000908 y muestran «S/ 70.00 − DSCTO S/ 7.00» |
| Beneficio | Un único uso `5194a7e1-494f-4cd0-91b6-f96c0ec4d648`, S/ 7, versión 1, periodo 2026, ligado al 000908 |
| Doble uso | Nueva evaluación: `limite_utilizado`, no elegible, sin crear contrato |
| Cumpleaños V3 | 15/12, origen WhatsApp, solicitud `5f585446-…`, intacto |

## 2. Observación de integración
- Evento ACEPTADO `87d1b399-d820-4ddb-a407-c7e2312644b2` en error `MANUAL_REVIEW`: «Conflicto de casillas en el lead 66146041 para RESERVA: el lead ya está marcado como ENTREGA».
- Causa: reutilización del Lead 66146041 de la prueba V3, que conservaba la casilla ENTREGA. No guarda relación con el descuento.
- La protección contra conflictos de casillas se mantiene sin cambios.
- Pendiente: acreditar el WhatsApp de reserva con enlace al contrato con descuento, usando un Lead nuevo y un cliente con beneficio disponible.

## 3. Solución mínima implementada
- Cierre administrativo de revisión (`cerrar_revision_kommo_envio`, solo administradores, motivo ≥10 caracteres): conserva estado `error`, error original, mensaje, intentos y checkpoints; añade `respuesta.revision_cerrada`, la exclusión persistente `respuesta.no_enviar` y una entrada en `manual_log`. Nunca marca el envío como enviado. Idempotente.
- Panel «Integración Kommo» → «Requiere revisión» → botón «Cerrar revisión» (solo admin). Un envío cerrado pasa a «Historial» como «Revisión cerrada» y deja de marcar el contrato con el punto rojo.
- El conflicto de casillas ya no se describe como «Kommo no respondió… se reintentará automáticamente»; ahora indica que requiere revisión y no se reintenta. El mensaje guardado del 000908 no se reescribe (la pantalla ya oculta la promesa de reintento).
- Pendiente de acción del administrador: cerrar la revisión del ACEPTADO del 000908 con motivo documentado.

## 4. Devolución local del 000908
- Puede registrarse. Al completarse, se crea una fila en la cola de devoluciones (estado pendiente) pero la automatización de devoluciones está apagada, así que no cambia la etapa ni envía mensajes.
- No se genera solicitud de cumpleaños: el cliente ya tiene cumpleaños registrado, el Lead 66146041 ya tuvo un Salesbot lanzado y el control de cumpleaños está apagado.
- Advertencia: esa fila quedará después del corte vigente; si en el futuro se activa la automatización de devoluciones, el 000908 movería el Lead a etapa 11 y enviaría el agradecimiento. Debe excluirse o revisarse antes de cualquier activación.

## 5. Contrato QA 000907
- Anulado (21:33, «QA V4 – GENERADO SIN DESCUENTO»), total S/ 70, sin uso de promoción.
- Pago de S/ 30 vigente: importe a regularizar administrativamente. Los S/ 40 restantes no son cobrables.

## 6. Alcance
Sin reenvíos, sin cambios de casillas en Kommo, sin cambios en importes, firmas, pagos, beneficios ni registros históricos. V1, V2, V3 y V5 sin modificaciones.
