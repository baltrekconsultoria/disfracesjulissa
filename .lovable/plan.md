

## Plan: Soporte para escáner QR y escritura manual de SKU

El escáner 3nstar SC506 actúa como teclado: "escribe" el contenido del QR (una URL como `https://disfracesjulissa.lovable.app/disfraz/{uuid}`) en el campo enfocado y envía Enter. El sistema debe soportar ambos modos: escaneo QR (URL completa) y escritura manual de SKU como contingencia.

### 1. Nuevo hook: `src/hooks/useScannerInput.ts`
- Función `extractDisfrazIdFromScan(input: string): string | null` que detecta si el texto contiene `/disfraz/{uuid}` y extrae el UUID.
- Si no es una URL, retorna `null` (indicando que es escritura manual de SKU).

### 2. Módulos a actualizar

**`src/pages/Recepcion.tsx`**
- En el Input de búsqueda, agregar `onKeyDown` para capturar Enter (el escáner lo envía automáticamente).
- Al detectar Enter: verificar si el texto es una URL escaneada (extraer UUID) o un SKU manual.
  - Si es UUID: buscar el disfraz por ID directo y sus alquileres activos, auto-seleccionar.
  - Si es SKU: comportamiento actual (búsqueda por ilike).

**`src/pages/Trazabilidad.tsx`**
- Mismo patrón en el Input de búsqueda: detectar URL escaneada → auto-seleccionar disfraz por ID. Si es SKU → búsqueda normal.

**`src/pages/Lavanderia.tsx`**
- En el Input de búsqueda del diálogo "Enviar a Lavandería": soportar scan QR → auto-seleccionar. SKU manual sigue funcionando.

**`src/pages/Taller.tsx`**
- En el Input de búsqueda del diálogo "Enviar a Taller": mismo tratamiento.

### Flujo de usuario
1. Usuario enfoca el campo de búsqueda
2. **Opción A (escáner):** Escanea QR → se escribe la URL → Enter automático → sistema detecta UUID → auto-selecciona disfraz
3. **Opción B (manual):** Escribe SKU (ej. "DJ-000001") → aparecen resultados → selecciona manualmente (o presiona Enter si hay 1 solo resultado)

### Archivos afectados
- `src/hooks/useScannerInput.ts` — nuevo
- `src/pages/Recepcion.tsx` — onKeyDown + lógica de detección
- `src/pages/Trazabilidad.tsx` — onKeyDown + lógica de detección
- `src/pages/Lavanderia.tsx` — onKeyDown + lógica de detección
- `src/pages/Taller.tsx` — onKeyDown + lógica de detección

