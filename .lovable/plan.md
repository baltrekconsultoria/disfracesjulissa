

## Plan: Corregir deteccion de QR scan para formatos sin URL y sin guiones

### Problema
El scanner industrial esta leyendo el QR y el campo recibe `disfraz-f1d98d012787434f92d37153b251dcc0` — sin el prefijo URL (`https://disfracesjulissa.lovable.app/`) y con el UUID sin guiones. El regex actual solo detecta `/disfraz/{uuid-con-guiones}`, por lo que no hace match y el texto se usa como busqueda textual, devolviendo 0 resultados.

### Nota sobre DJ-000044
El QR escaneado contiene el ID `f1d98d01-2787-434f-92d3-7153b251dcc0` que corresponde a **DJ-000046** (OSO CREMA CUTE MUJER), no a DJ-000044. La etiqueta fisica puede estar pegada en el disfraz equivocado.

### Solucion

**Archivo: `src/hooks/useScannerInput.ts`**

Ampliar la funcion `extractDisfrazIdFromScan` para detectar 3 formatos:

1. **URL completa**: `https://disfracesjulissa.lovable.app/disfraz/f1d98d01-2787-434f-92d3-7153b251dcc0` (actual)
2. **Path con guiones**: `disfraz-f1d98d01-2787-434f-92d3-7153b251dcc0`
3. **Path sin guiones en UUID**: `disfraz-f1d98d012787434f92d37153b251dcc0`

Agregar funcion auxiliar que inserta guiones en un hex de 32 chars para formar UUID estandar (`8-4-4-4-12`).

```typescript
// Nuevo regex mas flexible
const DISFRAZ_PATTERN = /disfraz[\/-]([0-9a-f\-]{32,36})/i;

function toUUID(hex: string): string {
  const clean = hex.replace(/-/g, "");
  if (clean.length !== 32) return hex;
  return `${clean.slice(0,8)}-${clean.slice(8,12)}-${clean.slice(12,16)}-${clean.slice(16,20)}-${clean.slice(20)}`;
}
```

### Archivo a modificar
- `src/hooks/useScannerInput.ts`

