# Fix: error al generar contrato por garantía múltiple

## Causa
El wizard ahora permite seleccionar varios tipos de garantía (ej: "BREVETE, EFECTIVO") y los guarda concatenados en `alquileres.garantia_tipo`. Pero existe un check constraint antiguo `chk_alquileres_garantia_tipo` que solo acepta valores únicos del set `['dni','brevete','pasaporte','otro']`, por eso falla el INSERT/UPDATE al finalizar el contrato tras la firma.

## Cambio (1 migración)

```sql
ALTER TABLE public.alquileres
  DROP CONSTRAINT IF EXISTS chk_alquileres_garantia_tipo;
```

No se necesita un nuevo constraint: el frontend ya valida la lista de tipos válidos en el wizard (paso 2) y los normaliza (`GARANTIA_LABEL`). El campo `garantia_tipo` queda como texto libre para soportar combinaciones como "BREVETE, EFECTIVO".

## Sin cambios de código
No hace falta tocar `AlquilerWizard`, `useAlquileres` ni el PDF: ya manejan correctamente el string concatenado.
