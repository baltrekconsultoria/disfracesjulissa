# Corregir un contrato ya generado y reenviar la versión actualizada al cliente

## Problema
Hoy, si el contrato se generó con un dato equivocado (garantía, montos, fechas, detalle), no hay botón para corregirlo y reenviarlo. El sistema nunca vuelve a generar el PDF, a propósito, y por eso la corrección del 000839 se tuvo que hacer a mano.

## Flujo propuesto (botón «Corregir y reenviar» en el detalle del contrato)

```text
Detalle del contrato -> Corregir datos -> Motivo obligatorio -> Vista previa del PDF
  -> Confirmar -> Se guarda la corrección + se rehace el PDF
  -> (opcional, marcado por el operador) Enviar actualización a Kommo
```

1. **Qué se puede corregir:** garantía (tipo, monto, documento), total, a cuenta, medio de pago, fechas de recojo y devolución, actividad y detalle. Los datos del cliente siguen con la corrección legal que ya existe. Los pagos se corrigen anulando y volviendo a registrar, como hoy.
2. **Quién puede:** usuarios con permiso de alquileres dentro de las 24 h desde la firma. Pasado ese plazo, solo Administración, igual que la corrección de identidad.
3. **Bloqueos:** no se corrigen contratos anulados. Las fechas no pueden chocar con otra reserva del mismo disfraz.
4. **Motivo obligatorio** (mínimo 10 caracteres) y registro **antes → después**, con usuario y hora, en un historial de correcciones visible en el detalle.
5. **PDF:** se vuelve a generar sobre la misma copia guardada, con la marca «VERSIÓN CORREGIDA N° 2 — fecha». El enlace que el cliente ya tiene abre automáticamente la versión nueva.
6. **Envío a Kommo (casilla opcional):**
   - Se adjunta el PDF corregido al mismo Lead y se agrega una nota «Contrato actualizado: motivo».
   - No se mueve la etapa del Lead ni se repite el aviso automático de reserva o entrega.
   - Si la casilla «Avisar al cliente por WhatsApp» está marcada, Kommo envía el mensaje con una plantilla nueva, «Contrato actualizado», que incluye el enlace. Lovable sigue sin enviar WhatsApp directamente.
7. **Resultado visible:** etiqueta «Corregido» en la lista y el detalle, más el estado del reenvío (enviado, pendiente o error, con botón de reintento).

## Lo que necesito de ti
- Confirmar los campos corregibles y el plazo de 24 h.
- La plantilla de WhatsApp «Contrato actualizado» en Kommo, o su campo o casilla. Mientras no exista, solo se adjunta el PDF y la nota, sin avisar al cliente.

## Detalle técnico
- Tabla nueva `contrato_correcciones_operativas` (numero_contrato, version, motivo, antes, despues, corregido_por, kommo_envio_id), con GRANT y RLS de solo lectura. La escritura solo pasa por la RPC `corregir_contrato_operativo` (SECURITY DEFINER, mismas reglas de permiso y 24 h que `corregir_identidad_contrato`, validación de disponibilidad con el trigger existente).
- Nuevo tipo de envío `ACTUALIZACION` en `kommo_envios` (permite varias filas por contrato con versión). La Edge Function reutiliza la cola: archivo, adjunto y notas, y se salta `event_prepared` y `stage_updated` salvo que esté marcado el aviso por WhatsApp, que usa un campo o casilla propio configurable.
- La ruta guardada `{n}/ACEPTADO.pdf` o `RECIBI.pdf` se sobrescribe para que el enlace público siga válido. La versión anterior se archiva como `{n}/historial/v{n}.pdf`.
- Pruebas: permisos y plazo de 24 h, bloqueo de anulados, que un reenvío no mueva la etapa y que no se duplique el envío.
- Requiere migración y despliegue de funciones: cada paso se ejecuta solo con tu autorización.
