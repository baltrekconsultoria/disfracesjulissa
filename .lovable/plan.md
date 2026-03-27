

## Plan: Unificar logica de escaneo QR en todos los modulos

### Problema

Solo el modulo de Inventario tiene deteccion automatica de QR en `onChange`. Los demas modulos (Recepcion, Lavanderia, Taller, Trazabilidad, Movimientos) solo detectan QR cuando el usuario presiona Enter (`onKeyDown`). Si el scanner envia el texto pero el Enter no se captura correctamente (campo sin foco, timing), el QR no se procesa.

Ademas, en el Inventario hay una condicion de carrera: el timeout de 200ms puede ser cancelado por nuevos caracteres si el scanner es lento, y no hay un handler de Enter como respaldo.

### Solucion

**1. Crear un hook reutilizable `useQRScanner`** que encapsule toda la logica de deteccion:
- Detecta QR en `onChange` con debounce de 200ms (para scanners que envian caracter por caracter)
- Tambien detecta en `onKeyDown Enter` como respaldo inmediato
- Retorna `{ inputProps, ref }` listo para conectar al `<Input>`
- Callback configurable: `onScanDetected(disfrazId, disfraz)`

**2. Aplicar el hook en todos los modulos con campos de escaneo:**

| Modulo | Campo actual | Cambio |
|--------|-------------|--------|
| `InventoryList.tsx` | onChange + timeout manual | Reemplazar con `useQRScanner` |
| `Recepcion.tsx` | Solo onKeyDown Enter | Agregar onChange auto-detect |
| `Lavanderia.tsx` | Solo onKeyDown Enter (x2 campos) | Agregar onChange auto-detect |
| `Taller.tsx` | Solo onKeyDown Enter (x2 campos) | Agregar onChange auto-detect |
| `Trazabilidad.tsx` | Solo onKeyDown Enter | Agregar onChange auto-detect |
| `Movimientos.tsx` | Solo onKeyDown Enter | Agregar onChange auto-detect |

**3. Agregar `autoFocus` a los campos de escaneo principales** en cada modulo para que el scanner funcione sin que el usuario toque la pantalla.

### Detalle tecnico del hook

```typescript
// src/hooks/useQRScanner.ts
function useQRScanner({ onDetected }) {
  const [value, setValue] = useState("");
  const timeoutRef = useRef(null);
  const ref = useRef<HTMLInputElement>(null);

  const processIfQR = useCallback(async (text: string) => {
    const id = extractDisfrazIdFromScan(text);
    if (!id) return false;
    const disfraz = await fetchDisfrazById(id);
    if (disfraz) { onDetected(id, disfraz); setValue(""); }
    else toast.error("Disfraz no encontrado");
    return true;
  }, [onDetected]);

  const onChange = (e) => {
    const v = e.target.value;
    setValue(v);
    clearTimeout(timeoutRef.current);
    if (extractDisfrazIdFromScan(v)) {
      timeoutRef.current = setTimeout(() => processIfQR(v), 200);
    }
  };

  const onKeyDown = async (e) => {
    if (e.key !== "Enter" || !value.trim()) return;
    e.preventDefault();
    clearTimeout(timeoutRef.current);
    const handled = await processIfQR(value);
    if (!handled) { /* fallback: busqueda por SKU */ }
  };

  return { value, setValue, ref, inputProps: { value, onChange, onKeyDown, ref } };
}
```

### Archivos a crear/modificar

| Archivo | Accion |
|---------|--------|
| `src/hooks/useQRScanner.ts` | Crear hook reutilizable |
| `src/components/inventory/InventoryList.tsx` | Usar hook, eliminar logica manual |
| `src/pages/Recepcion.tsx` | Agregar onChange auto-detect + autoFocus |
| `src/pages/Lavanderia.tsx` | Agregar onChange auto-detect en ambos campos |
| `src/pages/Taller.tsx` | Agregar onChange auto-detect en ambos campos |
| `src/pages/Trazabilidad.tsx` | Agregar onChange auto-detect + autoFocus |
| `src/pages/Movimientos.tsx` | Agregar onChange auto-detect + autoFocus |

### Resultado
- Escanear QR funciona en TODOS los modulos sin depender exclusivamente del Enter
- AutoFocus garantiza que el scanner funcione sin tocar la pantalla
- Logica centralizada: un solo lugar para corregir bugs de escaneo en el futuro

