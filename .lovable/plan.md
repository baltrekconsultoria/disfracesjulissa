# Corregir mensaje rojo tras "Disfraz a pedido" y probar el flujo completo

## Qué pasa (confirmado)
- El disfraz SÍ se guarda bien: DJ-001064, DJ-001065 y DJ-001066 existen con sus piezas y su QR.
- El aviso "Otro usuario tomó el disfraz … Se descartó tu borrador" sale al llegar a Alquileres: había un borrador de alquiler anterior (de una prueba previa) cuyo disfraz ya está alquilado. Al abrir el asistente se valida ese borrador viejo, se muestra el aviso y se limpia el asistente, lo que además puede borrar el disfraz nuevo que venía precargado.
- El mensaje es engañoso: el disfraz lo tomó el mismo usuario en una prueba, no "otro usuario".

## Cambios
1. Cuando se llega desde "Guardar y alquilar", el disfraz nuevo manda: el borrador anterior se deja a un lado sin aviso rojo y el asistente abre limpio con el disfraz recién creado en el paso 1.
2. La validación del borrador viejo nunca debe limpiar un asistente que ya tiene el disfraz precargado.
3. Texto del aviso corregido: "El disfraz X del borrador anterior ya está alquilado o reservado. Se descartó ese borrador." (aviso informativo, no rojo), y reconocer también contratos propios por quien los creó.
4. "Guardar" (sin alquilar): mostrar QR y cerrar sin navegar ni mostrar avisos extra; un solo mensaje de éxito (hoy salen dos: "Disfraz registrado exitosamente" y "Disfraz DJ-… creado").

## Plan de pruebas (automatizadas + navegador)
- Guardar → QR → cerrar: sin mensajes de error, borrador limpio.
- Guardar y alquilar con borrador viejo de disfraz alquilado → asistente abre con el disfraz nuevo, sin aviso rojo.
- Guardar y alquilar sin borrador previo → disfraz precargado.
- Clic fuera / Escape / cerrar pestaña → avance recuperado al reabrir.
- Doble clic en Guardar → un solo disfraz.
- Nombre+talla repetido → confirmación de duplicado.
- Celular/tablet: misma secuencia en pantalla pequeña.
- Recorrido real en navegador con sesión iniciada, con capturas; los disfraces de prueba creados se dan de baja al final.

## Detalle técnico
- `AlquilerWizard.tsx`: en el efecto de hidratación, si `initialDisfrazId` existe, limpiar el borrador sin validar/`reset()`; proteger el `reset()` del callback con una referencia "precargado".
- `useAlquilerDraft.ts`: `already_contracted_by_me` también con `created_by`; texto del aviso.
- `DisfrazPedidoRapidoDialog.tsx`: quitar el toast duplicado.
- Tests nuevos en `pedidoRapido.test.ts` y del borrador.
