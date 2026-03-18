

## Plan: Actualizar data existente y color de "Observado"

### 1. Actualizar datos existentes en la base de datos

Ejecutar un UPDATE para que todos los disfraces con `condicion_general = 'dañado'` o `condicion_general = 'desgastado'` que aún tienen `estado_alquiler != 'observado'` se actualicen a `estado_alquiler = 'observado'`. Esto sincroniza la data histórica con la regla de negocio ya implementada en el formulario.

```sql
UPDATE disfraces 
SET estado_alquiler = 'observado', updated_at = now()
WHERE condicion_general IN ('dañado', 'desgastado') 
  AND estado_alquiler != 'observado'
  AND activo = true;
```

### 2. Cambiar color del badge "Observado"

Actualmente usa `accent` (teal/turquesa), que se confunde con otros estados. Cambiarlo a un color llamativo como **naranja/ámbar** usando clases personalizadas:

**En `EstadoBadge.tsx`:**
- Cambiar `observado` de `bg-accent/15 text-accent border-accent/25` a `bg-orange-100 text-orange-700 border-orange-300` (un naranja llamativo y distinto de los demás estados)

**En `Recepcion.tsx`** (si tiene estilos de estado similares): actualizar también el color de "observado".

### Archivos a modificar
- `src/components/inventory/EstadoBadge.tsx` — color del badge observado
- `src/pages/Recepcion.tsx` — color de observado en ESTADO_COLORS si existe
- **Data update** vía insert tool para actualizar registros existentes

