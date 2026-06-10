## Problema

Al crear un nuevo contrato, el cliente firma **ACEPTADO** dentro del wizard (`FirmaClienteDialog`), pero la fila se guarda con `firma_cliente` ✅ y `contrato_generado_at` = NULL ❌.

Como `AlquilerDetailDialog` y la tabla calculan el estado del flujo en base a `contrato_generado_at`, el contrato aparece como **"Pendiente ACEPTADO"** después de haberlo firmado, obligando al usuario a abrir el detalle, pulsar "Generar contrato" y volver a firmar (segunda firma redundante) para que recién pase a **"Pendiente RECIBÍ"**.

## Solución

Sellar el contrato (`contrato_generado_at = now()`) en el mismo update donde se persiste la firma ACEPTADO al crear el alquiler. Una sola firma → estado pasa directo a **Pendiente RECIBÍ**.

### Cambio único

**`src/components/alquileres/AlquilerWizard.tsx`** — en `handleConfirmCreate`, dentro del bloque que ya hace `supabase.from("alquileres").update({...}).in("id", allIds)` cuando hay `firmaDataUrl`, añadir:

```ts
contrato_generado_at: new Date().toISOString(),
```

junto a `firma_cliente`, `firma_cliente_at`, `firma_cliente_by`.

### Por qué esto basta

- El detalle ya considera `contrato_generado_at && !firma_recibi → "pendiente_recibi"`.
- La tabla de `Alquileres.tsx` usa la misma lógica para el badge.
- El trigger `sync_alquiler_to_disfraz` ya contempla `contrato_generado_at IS NOT NULL` para marcar el disfraz como `alquilado` (lo que corresponde a un ACEPTADO firmado).
- El modo finalize (sellar contratos antiguos sin firma) sigue funcionando igual: pasa por `useGenerarContrato`, que ya setea `contrato_generado_at`.

### Fuera de alcance

- No se toca `useCreateAlquilerGrupo` (mantiene el shape actual; el sellado se hace en el mismo paso de firma para evitar regresiones en flujos sin firma futuros).
- No se modifica DB ni PDFs.
- No se toca la lógica de RECIBÍ.
