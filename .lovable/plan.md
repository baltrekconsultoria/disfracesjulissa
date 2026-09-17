# No perder el avance de un contrato si la ventana se cierra

## Cómo funciona hoy (verificado)

- El asistente de **nuevo alquiler** ya guarda un borrador en el navegador y ofrece "Continuar borrador"
  al reabrirlo, pero guarda solo disfraces, cliente, paso y el formulario: se pierden el Lead de Kommo,
  la opción "el cliente se lo lleva ahora" y el total editado a mano.
- Al tocar **fuera de la ventana o Escape** el asistente se cierra de inmediato, sin avisar.
- El guardado al salir escucha `beforeunload`, que en celulares y tablets muchas veces no llega;
  el último cambio puede perderse.
- Las pantallas de **Generar contrato definitivo / Editar contrato** y la de **entrega (RECIBÍ)** no
  guardan nada: al cerrarlas se pierde todo lo escrito.

## Qué se va a hacer

### 1. Aviso antes de cerrar
En las tres pantallas, al tocar fuera, pulsar Escape o la X aparece un aviso corto con tres opciones:
**Seguir editando**, **Guardar y salir** (opción principal) y **Descartar avance**. Mientras se está
generando el contrato o subiendo la firma, la ventana no se cierra por accidente.

### 2. Guardado más completo y a prueba de cortes
- Se guarda además: Lead de Kommo, "el cliente se lo lleva ahora", total editado manualmente y el paso exacto.
- Guardado inmediato al cambiar de paso y cada vez que la pantalla se oculta, se bloquea el equipo o
  se cambia de app (eventos que sí funcionan en celular y tablet), no solo al cerrar la pestaña.
- El aviso "Guardado hace X" queda siempre visible en el pie del asistente, para que el usuario sepa
  que su avance está a salvo.
- Los borradores con más de 7 días se descartan solos al abrir, para no retomar datos viejos.

### 3. Borradores también en contrato definitivo y en entrega
- "Generar contrato definitivo / Editar contrato": se guarda un borrador por número de contrato; al
  volver a abrir ese mismo contrato se ofrece "Continuar borrador" o "Empezar de nuevo".
- Entrega (RECIBÍ): igual, guardado por número de contrato, incluyendo los datos de quien recoge y
  la garantía. La firma manuscrita nunca se guarda en el borrador.
- Al completar la operación el borrador correspondiente se borra automáticamente.

### 4. Continuidad reserva → entrega
Si el usuario marca "se lo lleva ahora" y la ventana de entrega se cierra por accidente, el contrato ya
quedó creado: al reabrirlo desde la lista se recupera el borrador de entrega en el punto exacto.

El avance se guarda en el mismo equipo y navegador donde se trabajó (según lo acordado); no se
sincroniza entre dispositivos.

## Detalle técnico

- `src/hooks/useAlquilerDraft.ts`: ampliar `AlquilerDraft` con `entregaAhora`, `kommoLeadInput`,
  `totalEditadoManual`; versionado v3 con migración desde v2; TTL de 7 días en `readAlquilerDraft`;
  nuevas claves con ámbito `finalize_<numero_contrato>` y `recibi_<numero_contrato>` mediante un
  helper genérico `readDraft/saveDraft/clearDraft(scope, userId)`.
- `src/components/alquileres/AlquilerWizard.tsx`: `onOpenChange` → `AlertDialog` de confirmación
  (`onInteractOutside`/`onEscapeKeyDown` con `preventDefault` mientras `isPending || firmaLoading`);
  flush en `pagehide` y `visibilitychange` además de `beforeunload`; guardado síncrono en cada
  `setStep`; hidratación y limpieza del borrador también en modo `isFinalize`.
- `src/components/alquileres/EntregaRecibiDialog.tsx`: mismo patrón de borrador + confirmación de
  cierre, excluyendo `firma_recibi` del contenido guardado.
- Tests nuevos en `src/test/` para el hook de borradores: persistencia de los campos añadidos,
  migración v2→v3, expiración por TTL y aislamiento por ámbito/contrato.
- Sin cambios en base de datos, Edge Functions ni integración Kommo.
