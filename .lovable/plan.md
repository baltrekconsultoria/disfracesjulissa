

## Plan: Corregir error de duplicado al registrar disfraz

### Problema
Al intentar registrar un nuevo disfraz, aparece el error "Ya existe un disfraz activo con el mismo nombre, categoría y talla", impidiendo el alta.

### Causa raíz
1. **Valor inicial de categoría inválido**: El formulario inicia con `categoria: "disfraz"`, que no corresponde a ninguna categoría válida (`vestuario`, `muñeco`). Esto puede causar comportamientos inesperados si el usuario no cambia la selección.
2. **Sin protección contra doble clic**: El botón "Registrar Disfraz" no se desactiva mientras la mutación está en curso, permitiendo inserciones duplicadas.
3. **Mensaje de error genérico**: Cuando ocurre el error 23505, no se indica qué disfraz existente está causando el conflicto.

### Solución

**1. Corregir valor inicial de categoría (`src/components/inventory/DisfrazForm.tsx`)**
- Cambiar `categoria: "disfraz"` → `categoria: "vestuario"` en INITIAL (línea 50)

**2. Deshabilitar botón durante envío**
- Verificar que el botón de submit ya tiene `disabled={isPending}` y que `isPending` cubre correctamente el estado de `createMutation`

**3. Mejorar mensaje de error con pre-validación**
- Antes de insertar, consultar si ya existe un disfraz activo con el mismo `UPPER(nombre)`, `categoria` y `talla`
- Si existe, mostrar un toast con el SKU del disfraz conflictivo: "Ya existe DJ-000086 (Spiderman Muñeco) con la misma categoría y talla"

### Archivos a modificar
- `src/components/inventory/DisfrazForm.tsx` — valor inicial + pre-check antes de insert
- `src/hooks/useDisfraces.ts` — mejorar mensaje de error en `useCreateDisfraz`

