

## Plan: Refactorizar input de búsqueda en InventoryList.tsx — single source of truth con useQRScanner

### Problema

En `InventoryList.tsx` existen **dos estados paralelos** para el mismo input:
- `searchInput` (línea 106) — estado local del componente
- `qrScanner.value` — estado interno del hook

El `handleSearchChange` (línea 167) recibe un `string`, llama `qrScanner.setValue(value)` que solo actualiza el valor interno pero **nunca ejecuta** `qrScanner.inputProps.onChange(e)`, que es donde vive la detección automática (debounce + regex + processQR).

### Solución

Eliminar `searchInput` como fuente de verdad del input y usar `qrScanner.value` como único estado. Mantener el debounce para la búsqueda de texto usando `qrScanner.value`.

### Cambios en `src/components/inventory/InventoryList.tsx`

**1. Eliminar estado duplicado y conectar correctamente:**

```typescript
// ELIMINAR línea 106:
// const [searchInput, setSearchInput] = useState("");

// CAMBIAR línea 107 — usar qrScanner.value como fuente:
const search = useDebounce(qrScanner.value, 350);
```

**2. Eliminar `handleSearchChange` (líneas 167-172) — ya no es necesario.**

**3. Agregar efecto para resetear paginación cuando cambia el valor del scanner:**

```typescript
useEffect(() => {
  setPage(0);
}, [qrScanner.value]);
```

**4. Actualizar el Input JSX (líneas 224-232) — usar inputProps directamente:**

```tsx
<Input
  {...qrScanner.inputProps}
  placeholder="Buscar SKU, nombre o escanear QR..."
  className="pl-9"
/>
```

Esto conecta `onChange`, `onKeyDown`, `ref` y `value` del hook directamente al input.

**5. Actualizar `onFallbackEnter` (línea 159) — ya no necesita setSearchInput:**

```typescript
onFallbackEnter: useCallback((val: string) => {
  // El valor ya está en qrScanner.value, solo resetear página
  setPage(0);
}, []),
```

**6. Actualizar referencias a `searchInput`:**
- Línea 192 (`resetFilters`): cambiar `setSearchInput("")` por `qrScanner.setValue("")`
- Línea 196 (`hasFilters`): cambiar `searchInput` por `qrScanner.value`

**7. Agregar `useEffect` a los imports (línea 1).**

### Resultado

- Una sola fuente de verdad para el input (`qrScanner.value`)
- Detección QR automática funciona via `onChange` del hook (debounce 200ms)
- Enter sigue funcionando como fallback
- Búsqueda de texto sigue funcionando via `useDebounce(qrScanner.value)`
- Cero renders innecesarios por estados duplicados
- El regex `/disfraz[\/-]([0-9a-f\-]{32,36})/i` ya soporta UUIDs con y sin guiones

### Archivo a modificar
- `src/components/inventory/InventoryList.tsx`

