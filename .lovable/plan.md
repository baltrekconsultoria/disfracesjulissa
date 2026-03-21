

## Plan: Agregar "De baja" y "Dañado" al estado de alquiler

### Cambios necesarios

**1. Migración SQL — agregar dos valores al enum `disfraz_estado_alquiler`**
```sql
ALTER TYPE disfraz_estado_alquiler ADD VALUE IF NOT EXISTS 'de_baja';
ALTER TYPE disfraz_estado_alquiler ADD VALUE IF NOT EXISTS 'dañado';
```

**2. `src/hooks/useDisfraces.ts`**
- Ampliar el tipo `DisfrazEstadoAlquiler` agregando `"de_baja" | "dañado"`
- Agregar las dos entradas al array `ESTADOS_ALQUILER`

**3. `src/components/inventory/EstadoBadge.tsx`**
- Agregar estilos y etiquetas para `de_baja` y `dañado` en los records `ALQUILER_STYLES` y `ALQUILER_LABELS`
- `de_baja`: estilo gris/tenue (consistente con la semántica de baja)
- `dañado`: estilo rojo/destructive

**4. `src/components/inventory/InventoryList.tsx`**
- No requiere cambios adicionales ya que itera dinámicamente sobre `ESTADOS_ALQUILER`

### Archivos a modificar
- 1 migración SQL (alter enum)
- `src/hooks/useDisfraces.ts`
- `src/components/inventory/EstadoBadge.tsx`

