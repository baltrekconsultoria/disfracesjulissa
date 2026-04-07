

## Plan: Corregir escaneo QR en Inventario

### Problema
El escáner CHZ 6007 funciona en Lavandería pero NO en Inventario. La causa es una **race condition** en el `onChange` del hook `useQRScanner.ts`.

En la línea 111, el `onChange` intenta detectar el UUID **mientras el escáner aún está escribiendo caracteres**. Cuando detecta el patrón a medio camino:
1. Dispara `onDetected` → causa un re-render de `InventoryList`
2. El re-render interfiere con los caracteres que el escáner aún está enviando
3. El cooldown se activa y absorbe el resto, dejando el flujo en estado inconsistente

Lavandería no tiene este problema porque su flujo solo procesa en `Enter/Tab`, cuando el escáner ya terminó de escribir.

### Solución
Eliminar la detección mid-stream del `onChange`. Solo detectar QR en `onKeyDown` (Enter/Tab), igual que Lavandería.

### Cambio único

**Archivo: `src/hooks/useQRScanner.ts`** — líneas 110-119

Reemplazar:
```typescript
// Check if QR pattern is present — fire immediately
if (extractDisfrazIdFromScan(v)) {
  console.debug("[QR-Scanner] Patrón detectado en onChange, disparando inmediatamente:", v.substring(0, 60));
  processQR(v);
} else {
  displayTimeoutRef.current = setTimeout(() => {
    setValue(bufferRef.current);
  }, 150);
}
```

Por:
```typescript
// Solo actualizar display para búsqueda manual — la detección QR ocurre en onKeyDown (Enter/Tab)
displayTimeoutRef.current = setTimeout(() => {
  setValue(bufferRef.current);
}, 150);
```

### Por qué funciona
- El escáner CHZ 6007 siempre envía `Enter` al final de la lectura
- `onKeyDown` (línea 122) ya maneja correctamente Enter/Tab con el buffer completo
- Al no disparar detección mid-stream, se elimina la race condition con el re-render
- La búsqueda manual por texto sigue funcionando igual (usa el debounce de 150ms)

### Riesgo
Mínimo. Un solo cambio de 8 líneas por 3. No afecta datos ni lógica de negocio. Alinea Inventario con el patrón que ya funciona en Lavandería, Taller y Recepción.

