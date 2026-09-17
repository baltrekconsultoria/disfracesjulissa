# Corregir el aviso repetido al cerrar en Alquileres

## Objetivo
El aviso de confirmación aparecerá únicamente cuando el usuario haga clic fuera de la ventana principal del contrato o de la entrega.

## Cambios
- Separar el clic exterior de las demás formas de cierre.
- Evitar que Escape, la X, “Cerrar/Cancelar” o la apertura/cierre de ventanas internas disparen este aviso.
- Impedir que acciones dentro de “Registrar pago” u otras ventanas superpuestas sean interpretadas como un clic exterior de la entrega.
- Mantener el guardado automático existente para no perder el avance cuando se cierre por otra vía.
- Corregir la advertencia visual detectada en los botones del aviso para evitar comportamientos inestables.

## Validación
- Probar contrato nuevo y entrega desde Alquileres.
- Confirmar que el aviso aparece una sola vez al hacer clic fuera.
- Confirmar que no aparece al escribir, registrar un pago, usar Escape, pulsar la X o los botones internos.
- Verificar que “Seguir editando”, “Descartar avance” y “Guardar y salir” funcionen correctamente.
- Ejecutar las pruebas y comprobar la aplicación en computadora y tamaño móvil.
