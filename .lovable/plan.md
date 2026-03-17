

## Diagnóstico

El escáner funciona correctamente: detecta la URL, extrae el UUID `f7cf7ea8-...` y encuentra el disfraz **AGUILA MARRÓN (DJ-000001)**. El problema es que este disfraz **no tiene alquileres activos** — sus alquileres son `observado` y `devuelto`. Por eso el sistema muestra "No se encontró alquiler activo para este disfraz" y limpia el campo, dejando al usuario sin contexto.

No es un bug del escáner, sino una **deficiencia de UX**: cuando se escanea un disfraz sin alquiler activo, el sistema debería mostrar información útil en vez de solo un toast fugaz.

## Solución

Modificar `src/pages/Recepcion.tsx` para mejorar el flujo post-escaneo cuando no hay alquiler activo:

1. **Mostrar información del disfraz encontrado** — En lugar de solo un toast, mostrar una tarjeta informativa con: SKU, nombre, talla, categoría y su estado actual (`disponible`, `baja`, etc.).

2. **Mostrar el último alquiler relacionado** — Si existe un alquiler previo (devuelto, observado), mostrarlo con su estado para que el usuario entienda la situación.

3. **No limpiar el contexto inmediatamente** — Mantener visible la info del disfraz con un botón para cerrar/buscar otro, en vez de volver al campo vacío.

4. **Mejorar el mensaje del toast** — Cambiar de genérico a específico: incluir el SKU/nombre del disfraz y su estado actual.

### Archivos a modificar
- `src/pages/Recepcion.tsx` — lógica del `onKeyDown` del scanner y nuevo estado para mostrar info del disfraz sin alquiler activo.

