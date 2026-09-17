# Paso 4: entrega ahora por defecto y ventana RECIBÍ completa

## Qué se comprobó

- En el paso 4 la opción marcada por defecto es **"Lo recogerá después"** (así se ve en tu captura). Con esa opción el sistema no abre la entrega, y el contrato queda como "Pendiente RECIBÍ": eso fue lo que pasó con el 000459.
- Los contratos 000455, 000456, 000457 y 000458 sí quedaron con la firma de entrega registrada; solo el 000459 quedó sin firmar.
- La ventana de entrega (RECIBÍ) ya existe y ya contiene todo lo necesario: quién recoge, documento y relación, tipo de garantía, datos del titular de la garantía, saldo pendiente y firma.

## Qué se va a hacer

1. **"El cliente se lo lleva ahora" queda preseleccionado** al llegar al paso 4 en contratos nuevos. Si el operador quiere lo contrario, sigue pudiendo elegir "Lo recogerá después" con un clic (nada se elimina).
2. **La ventana RECIBÍ se abre siempre** tras generar el contrato con esa opción, con toda su información completa (garantía, quién recoge, datos del titular, saldo y firma), tal como está hoy. No se cambia ningún campo ni regla de esa ventana.
3. **Si por algún motivo no pudiera abrirse**, se mantiene lo ya añadido: reintento automático, aviso rojo arriba del listado y botón "Entregar" en la fila del contrato.
4. **Aviso claro en el paso 4**: el texto de confirmación indica que, al confirmar, se abrirá la entrega y firma RECIBÍ.
5. Los borradores guardados con la opción anterior se respetan: si el operador ya había elegido explícitamente "Lo recogerá después", al reanudar se conserva su elección.

## Detalles técnicos

- `src/components/alquileres/AlquilerWizard.tsx`: el estado `entregaAhora` pasa a iniciarse en `true` para contratos nuevos (no aplica al modo finalizar, que no muestra este bloque); la restauración de borrador conserva el valor guardado, distinguiendo "no definido" de `false`.
- `src/hooks/useAlquilerDraft.ts`: al leer un borrador antiguo sin el campo, se asume la nueva preselección; el resto de la migración v2→v3 no cambia.
- Sin cambios en `EntregaRecibiDialog.tsx` (contenido de la ventana intacto), ni en base de datos, ni despliegues.
- Validación: pruebas automáticas existentes más un caso nuevo de borrador, revisión de tipos y compilación.
