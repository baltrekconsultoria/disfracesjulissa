

## Análisis: 4 ajustes finales de rendimiento QR

### 1. Eliminar `fetchDisfrazById` de `useScannerInput.ts`
**Estado: NO implementado — código muerto pendiente de limpiar**

La función existe en líneas 26-34 de `useScannerInput.ts`, pero ya no se usa en ningún lugar (el hook `useQRScanner.ts` ya no la importa desde la refactorización anterior). Es código muerto que debe eliminarse junto con el import de `supabase`.

**Cambio**: Eliminar líneas 1 y 23-34. Dejar solo `extractDisfrazIdFromScan` y `toUUID`.

---

### 2. Caché local con `staleTime` de 5 minutos
**Estado: NO implementado**

La query en `InventoryList.tsx` línea 126 usa `supabase.from("disfraces").select(...)` directamente — es una llamada imperativa dentro de un callback, no usa React Query. No hay cache; cada escaneo del mismo UUID hace una petición de red nueva.

**Cambio**: No es trivial agregar `staleTime` aquí porque no es una query declarativa de React Query — es un `await` dentro de `onDetected`. Para implementar cache real habría que:
- Crear un mini-cache con `Map<string, {data, timestamp}>` dentro del componente
- O migrar a `queryClient.fetchQuery()` con `staleTime`

La opción más limpia es usar `queryClient.fetchQuery` con una queryKey `["disfraz-scan", id]` y `staleTime: 5 * 60 * 1000`.

---

### 3. Disparo inmediato sin esperar 50ms
**Estado: NO implementado — actualmente usa `setTimeout(debounceMs)`**

En `useQRScanner.ts` línea 86-88, cuando el regex detecta el patrón, aún espera 50ms antes de llamar `processQR`. El scanner CHZ 6007 envía ~80 caracteres en ~150ms. El debounce de 50ms existe para asegurar que la URL completa llegó, pero el regex ya valida que el UUID está completo (32-36 caracteres hex). Si el regex matchea, el UUID ya está completo — el debounce es innecesario.

**Cambio**: Llamar `processQR(v)` de forma síncrona cuando `extractDisfrazIdFromScan(v)` retorna un ID válido, sin `setTimeout`.

---

### 4. Pre-render con skeleton al detectar ID
**Estado: NO implementado**

Actualmente `onDetected` espera a que la query termine (`await supabase...`) antes de llamar `setDetailDisfraz(d)`. El usuario no ve nada hasta que la respuesta llega (~130-200ms).

**Cambio**: 
- Crear un estado `detailLoading` que se active inmediatamente al detectar el ID
- Abrir el modal/panel de detalle con skeleton mientras la query carga
- Reemplazar el skeleton con datos reales cuando la query responda

---

### Resumen de implementación

| Punto | ¿Existe? | Archivo |
|-------|----------|---------|
| Eliminar `fetchDisfrazById` | No limpiado | `useScannerInput.ts` |
| Cache `staleTime` 5min | No existe | `InventoryList.tsx` |
| Disparo inmediato sin debounce | No existe | `useQRScanner.ts` |
| Pre-render skeleton | No existe | `InventoryList.tsx` + `DisfrazDetail.tsx` |

### Archivos a modificar
1. **`src/hooks/useScannerInput.ts`** — eliminar `fetchDisfrazById` y su import
2. **`src/hooks/useQRScanner.ts`** — disparo síncrono cuando regex valida
3. **`src/components/inventory/InventoryList.tsx`** — agregar cache con `queryClient.fetchQuery`, estado `detailLoading`, abrir modal con skeleton inmediato

### Riesgo
Bajo. Ningún cambio altera datos ni lógica de negocio. Solo optimización de rendimiento del flujo de escaneo.

