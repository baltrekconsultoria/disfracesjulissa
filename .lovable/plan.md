

## Plan: Corregir detección QR del escáner físico — problema de race condition

### Causa raíz identificada

El escáner CHZ 6007 escribe la URL del QR carácter por carácter a alta velocidad (~1-3ms entre teclas) y envía Enter al final. El problema es una **race condition**:

1. El escáner empieza a escribir `https://disfracesjulissa.lovable.app/disfraz/uuid...`
2. A mitad del tipeo, el regex detecta el UUID → `processQR` se dispara → `clearInput()` borra el campo
3. El escáner **sigue enviando caracteres** (los que faltan + Enter)
4. Esos caracteres restantes se acumulan en el input ahora vacío como "basura"
5. Cuando llega el Enter, el sistema intenta procesar esa basura como texto de búsqueda (`onFallbackEnter`)
6. Resultado: el detalle se abre brevemente pero la búsqueda basura lo interfiere, o el usuario solo ve "no pasa nada"

Además, `qrScannerRef` en `InventoryList.tsx` está declarado como objeto plano (`{ current: null }`) en vez de `useRef`, así que se recrea en cada render y las referencias de foco se pierden.

### Solución

#### 1. Agregar cooldown post-detección en `useQRScanner.ts`
Después de detectar un QR exitosamente, activar un periodo de **cooldown de 400ms** donde se ignoran todos los `onChange` y `onKeyDown`. Esto deja que el escáner termine de enviar todos los caracteres (incluyendo Enter) sin que interfieran.

```text
Flujo corregido:
Escáner tipea URL → UUID detectado → processQR → cooldown ON (400ms)
→ caracteres restantes del escáner: IGNORADOS
→ Enter del escáner: IGNORADO
→ cooldown expira → clearInput → listo para siguiente escaneo
```

#### 2. Mover el clear DESPUÉS del cooldown
En vez de limpiar el input inmediatamente (que causa la basura), limpiar cuando termine el cooldown y el escáner ya dejó de enviar caracteres.

#### 3. Corregir `qrScannerRef` en `InventoryList.tsx`
Cambiar de objeto plano a `useRef` para que la referencia persista entre renders y la recuperación de foco funcione correctamente.

### Archivos a modificar

| Archivo | Cambio |
|---------|--------|
| `src/hooks/useQRScanner.ts` | Agregar `cooldownRef` + ignorar eventos durante cooldown + limpiar después del cooldown |
| `src/components/inventory/InventoryList.tsx` | Cambiar `qrScannerRef` de objeto plano a `useRef` |

### Riesgo
Bajo. Solo cambia la temporización interna del hook. No afecta datos, queries ni lógica de negocio. Los módulos que usan `useQRScanner` (Lavandería, Taller, etc.) se benefician automáticamente.

