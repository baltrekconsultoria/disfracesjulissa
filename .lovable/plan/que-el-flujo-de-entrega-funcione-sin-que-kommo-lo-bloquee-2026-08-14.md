# Que el flujo de entrega funcione, sin que Kommo lo bloquee

## Qué se ve en la captura (verificado en el código)

1. **El botón "Entregar y firmar RECIBÍ" está deshabilitado.** No es por Kommo: en
   `AlquilerDetailDialog.tsx` el botón solo se habilita si el traslado interno está
   `recepcionado`. En este contrato el traslado sigue en `pendiente`, así que el operador
   no puede entregar aunque el cliente esté al frente.
2. **El bloque rojo de Kommo** es un aviso informativo: el cliente tiene un teléfono que no
   es un celular peruano válido (9 dígitos empezando en 9), por eso el envío del contrato a
   Kommo queda en "Error". Ese error **no** bloquea la entrega ni la firma; solo se ve feo y
   parece un fallo del contrato.

## Qué se va a hacer

### 1. Desbloquear la entrega (flujo principal)
- El botón "Entregar y firmar RECIBÍ" queda siempre habilitado.
- Si el traslado todavía no está recepcionado, al pulsarlo aparece una confirmación:
  "El disfraz aún figura en traslado (estado: pendiente). ¿Confirmas que ya está físicamente
  en el almacén de entrega?" — con opción Cancelar / Continuar.
- Si continúa, se registra la entrega y firma RECIBÍ normalmente, y se deja constancia en las
  notas internas del contrato de que se entregó con traslado pendiente y qué usuario lo hizo.
- El texto de ayuda pasa de "Esperando que el disfraz llegue…" a un aviso ámbar no bloqueante.

### 2. Kommo deja de verse como un fallo del contrato
- El estado de Kommo con teléfono inválido se muestra como aviso ámbar ("Pendiente: falta
  celular válido") en vez de badge rojo "Error", con el texto: "El contrato es válido; solo
  falta el envío por WhatsApp".
- Se agrega un botón "Actualizar teléfono" junto al aviso, que abre la edición del cliente;
  al guardar un celular válido, el reintento a Kommo se habilita al instante.
- No se cambia la lógica de la integración Kommo ni sus edge functions: la validación de
  celular peruano se mantiene igual.

## Detalle técnico

- `src/components/alquileres/AlquilerDetailDialog.tsx`: quitar `disabled={!trasladoEntregado}`;
  agregar `AlertDialog` de confirmación cuando `!trasladoEntregado`; ajustar el texto de ayuda.
- `src/components/alquileres/EntregaRecibiDialog.tsx`: al confirmar con traslado pendiente,
  anexar nota interna ("Entrega con traslado pendiente — <usuario> — <fecha>") en `alquileres.notas`.
- `src/components/alquileres/KommoEnvioStatus.tsx`: cuando `ultimo_error` es el de celular
  inválido, renderizar badge ámbar + mensaje suavizado + botón "Actualizar teléfono".
- Sin migraciones de base de datos y sin cambios en `supabase/functions/_shared/kommo.ts`.
