# Permitir recoger el mismo día aunque el disfraz requiera traslado

Hoy, cuando algún disfraz del contrato requiere traslado interno, el selector de fecha de recojo bloquea los días anteriores al buffer (por defecto +1 día / 24 horas). Se quitará ese bloqueo y se reemplazará por una advertencia visible.

## Cambios

1. Fecha mínima de recojo
   - El mínimo pasa a ser siempre el día de hoy, exista o no traslado. Ya no se suma el buffer.
   - La fecha de devolución sigue sin poder ser anterior a la de recojo.

2. Advertencia (no bloqueante)
   - Se mantiene el aviso "Requiere traslado interno" en el paso de disfraces.
   - En el paso de fechas, si la fecha de recojo elegida es menor que la fecha recomendada (hoy + buffer), se muestra una alerta destacada: el traslado debe coordinarse de urgencia porque no se cumple el plazo recomendado de 24 horas, y el recojo podría demorar.
   - El texto informativo cambia de "la fecha mínima de recoge es X" a "fecha recomendada de recojo: X".

3. Prioridad y trazabilidad del traslado
   - Si la fecha de recojo es urgente (por debajo del buffer), el traslado se crea con `fecha_limite` igual a la fecha/hora de recojo en lugar de restarle el buffer (evita límites en el pasado), manteniendo prioridad alta.
   - La nota de traslado del contrato indicará "TRASLADO URGENTE" en ese caso.

4. Confirmación
   - Al confirmar con recojo urgente, el paso de resumen muestra la advertencia para que el operador la vea antes de firmar. No se bloquea el flujo.

## Detalle técnico

Archivo único: `src/components/alquileres/AlquilerWizard.tsx`
- `minFechaRecoge`: eliminar el `+ bufferDias` condicional; usar siempre hoy.
- Nuevo derivado `trasladoUrgente` = hay traslado && fecha_recoge < hoy + buffer.
- `trasladoFechaLimite`: `max(fechaRecoge - buffer, ahora)`; si urgente usar la fecha de recojo.
- Ajustar textos del bloque de aviso de traslado, agregar alerta en el paso de fechas y en el resumen.

Sin cambios de base de datos ni del layout del PDF (solo el texto de la nota de traslado cuando es urgente).
