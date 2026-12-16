# Ocultar y desplegar la lista de clientes

## Resultado esperado
En «Clientes y promociones», los nombres de la tarjeta «Clientes» estarán ocultos inicialmente. Una sola flecha permitirá desplegar y volver a ocultar toda la lista, siguiendo el estilo de «Alquileres y Contratos».

## Cambios
1. Mantener visibles el título «Clientes», la búsqueda y los filtros de Estado y Clasificación.
2. Añadir debajo de los filtros un control «Lista de clientes» con flecha: hacia la derecha al cerrar y hacia abajo al abrir.
3. Ocultar inicialmente los botones con nombres, los motivos de revisión que repiten nombres y la paginación. Mostrarlos juntos al abrir la lista.
4. Mantener los avisos de carga, error y ausencia de resultados visibles, para que la búsqueda siga dando información aunque la lista esté cerrada.
5. Conservar la selección del cliente, la página y los filtros al cerrar y reabrir. No alterar la ficha del cliente seleccionado ni las otras pestañas.

## Detalles técnicos
- Limitar el cambio a la presentación de `src/pages/ClientesComercial.tsx`.
- Usar `Collapsible`, `CollapsibleTrigger`, `CollapsibleContent` y `ChevronDown`, siguiendo el patrón verificado en `src/pages/Alquileres.tsx`.
- Controlar la apertura con estado local, inicialmente cerrado, y permitir el uso del control con teclado.
- No cambiar consultas, clasificación, consentimientos, contratos, promociones ni automatizaciones. No modificar datos ni enviar mensajes.

## Verificación
- Comprobar que los nombres estén ocultos al entrar y que la búsqueda y los filtros permanezcan visibles.
- Abrir y cerrar con clic y teclado; comprobar la orientación de la flecha.
- Buscar, filtrar y navegar entre páginas con la lista abierta.
- Seleccionar un cliente y comprobar que cerrar y reabrir no borre su selección ni sus filtros.
- Revisar la presentación en pantalla amplia y estrecha, y comprobar que no aparezcan errores.

## Publicación
El cambio se comprobará primero en la vista previa. La publicación no está incluida en este cambio visual.
