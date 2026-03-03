

## Plan: Agregar campo "Precio de Alquiler" (PEN)

### 1. Migración de base de datos
Agregar columna `precio_alquiler` tipo `numeric` nullable a la tabla `disfraces`, default `NULL`.

```sql
ALTER TABLE public.disfraces ADD COLUMN precio_alquiler numeric DEFAULT NULL;
```

### 2. Formulario (`src/components/inventory/DisfrazForm.tsx`)
- Agregar `precio_alquiler: string` al `FormData` (string para control del input, se convierte a number al guardar).
- En el paso "Identificación", debajo del grid de Género/Talla/Temporada, agregar un campo Input tipo number con prefijo "S/" y placeholder "0.00".
- Incluir en el payload de creación/edición: `precio_alquiler: parseFloat(form.precio_alquiler) || null`.
- Mostrar en el resumen del paso "Condición".
- Pre-llenar al editar.

### 3. Hook (`src/hooks/useDisfraces.ts`)
- Agregar `precio_alquiler: number | null` a la interfaz `Disfraz`.
- Agregar `precio_alquiler?: number | null` a `DisfrazInsert`.

### Archivos afectados
- `supabase/migrations/` — nueva migración
- `src/hooks/useDisfraces.ts` — tipos
- `src/components/inventory/DisfrazForm.tsx` — campo en formulario y payload

