

## Plan: Corregir escaneo QR en modulo de Inventario

### Diagnostico

El campo de busqueda solo detecta QR al presionar Enter (`onKeyDown`). Los escaneres industriales envian la URL como pulsaciones de teclado + Enter, pero hay dos problemas:

1. **El campo no tiene autofocus** — si el operador no toca el campo antes de escanear, el input del scanner va a "ninguna parte"
2. **Solo detecta en Enter** — si el scanner envia un salto de linea distinto o el input pierde foco entre caracteres, no se procesa
3. **En movil con camara** — el QR abre la URL directamente en el navegador, navegando a `/disfraz/{uuid}` que ya funciona via `DisfrazPage`

### Solucion

**Archivo: `src/components/inventory/InventoryList.tsx`**

1. **Autofocus** en el campo de busqueda al montar el componente (`autoFocus` o `useRef` + `focus()`)
2. **Deteccion en `onChange`** ademas de `onKeyDown` — cuando el valor del input contiene una URL de disfraz completa (regex match), procesarla automaticamente sin esperar Enter. Usar un pequeño timeout (~300ms) para esperar que el scanner termine de escribir la URL completa antes de actuar
3. **Limpiar el campo** inmediatamente al detectar un QR scan para evitar que el debounce de busqueda filtre por la URL

### Cambio tecnico

```
// En InventoryList.tsx:
// 1. Agregar ref al input con autoFocus
const searchRef = useRef<HTMLInputElement>(null);

// 2. En onChange, detectar URL de QR automaticamente
const handleSearchChange = (value: string) => {
  setSearchInput(value);
  setPage(0);
  // Detectar QR URL sin esperar Enter
  const disfrazId = extractDisfrazIdFromScan(value);
  if (disfrazId) {
    // Procesar scan automaticamente
    procesarScan(disfrazId);
  }
};

// 3. Extraer logica de scan a funcion reutilizable
async function procesarScan(disfrazId: string) {
  setSearchInput("");
  const { data, error } = await supabase...
  if (data) setDetailDisfraz(data);
  else toast.error("No se encontro el disfraz");
}
```

### Archivo a modificar
- `src/components/inventory/InventoryList.tsx` — autofocus + deteccion automatica de QR en onChange

### Resultado
- El scanner industrial funciona aunque el operador no presione el campo primero (autofocus)
- La deteccion es automatica al pegar o escribir una URL de QR, sin depender exclusivamente del Enter
- Funciona tanto con data existente como con registros futuros

