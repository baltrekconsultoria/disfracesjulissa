

## Plan: Optimizar useQRScanner con useRef y eliminar doble query

### Análisis de la propuesta

| Punto | ¿Viable? | Detalle |
|-------|----------|---------|
| **useRef en lugar de useState** | ✅ Sí, con matiz | Usar `useRef` para acumular texto del scanner elimina ~40 re-renders por escaneo. Pero el input necesita un valor controlado para que el usuario vea lo que escribe en búsquedas manuales. Solución: usar `useRef` como buffer interno y solo hacer `setValue` una vez al final (o en debounce para búsqueda textual). |
| **Detección solo con regex match o Enter** | ✅ Ya implementado parcialmente | El regex solo se evalúa en `onChange`, lo cual es barato. El problema real son los re-renders por `setValue` en cada carácter. |
| **Eliminar doble query** | ✅ Sí | Actualmente `processQR` llama `fetchDisfrazById` (query 1), y luego `InventoryList.onDetected` hace otra query con join de ubicaciones (query 2). Son secuenciales. Se debe eliminar la primera. |
| **Query única con React Query** | ⚠️ Parcial | El `onDetected` de InventoryList ya hace la query correcta con join. Migrar a React Query agregaría cache pero complejidad innecesaria para una consulta puntual por ID. Mantener la query directa es suficiente. |
| **Limpieza silenciosa** | ✅ Sí | Limpiar el ref y el input DOM directamente (`ref.current.value = ""`) sin `setValue` evita un render extra. |

### Cambios a implementar

**Archivo 1: `src/hooks/useQRScanner.ts`**
- Cambiar la firma de `onDetected` para recibir solo `(disfrazId: string)` — sin el objeto disfraz
- Reemplazar `useState("")` por `useRef("")` como buffer interno del scanner
- Mantener un `useState` solo para exponer el valor al componente (para búsqueda textual), pero actualizarlo con debounce en lugar de en cada carácter
- Eliminar `fetchDisfrazById` del hook — solo extraer UUID y llamar `onDetected(id)`
- Limpiar input vía `ref.current.value = ""` + resetear el buffer ref
- Re-focus automático del input después de procesar un QR
- Eliminar import de `fetchDisfrazById`

**Archivo 2: `src/hooks/useScannerInput.ts`**
- Eliminar la función `fetchDisfrazById` (ya no se usa desde el hook)
- Mantener solo `extractDisfrazIdFromScan` y `toUUID`

**Archivo 3: `src/components/inventory/InventoryList.tsx`**
- Actualizar el callback `onDetected` para recibir solo `(disfrazId: string)` — ya lo hace así actualmente, solo confirmar compatibilidad
- Sin otros cambios necesarios, ya hace la query correcta

### Resultado esperado
- **~40 re-renders eliminados** por cada escaneo QR (de un disfraz con URL de ~80 caracteres)
- **1 query en lugar de 2** — ahorro de ~150-300ms de latencia de red
- **Latencia total estimada**: de ~380ms a ~180ms (debounce 50ms + 1 query ~130ms)
- Sin impacto en búsqueda textual ni en otros módulos
- Compatible con el escáner CHZ 6007 y cualquier scanner HID

