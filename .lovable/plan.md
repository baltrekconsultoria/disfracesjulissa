## Diagnóstico

DJ-000659 sí existe, está activo, en estado `disponible`, ubicado en `Almacén Principal (Breña) > TEMPORAL`. Debería aparecer.

**Causa raíz:** El almacén de Breña tiene **1 520 ubicaciones descendientes**. El wizard arma la lista completa de esos IDs y la envía como filtro `.in("ubicacion_id", [1520 ids...])` a Supabase. La URL resultante (PostgREST usa querystring) **excede el límite del servidor** y la respuesta vuelve vacía sin error visible — por eso muestra "0 resultado(s)" tanto en la pestaña **Buscar** como en **Por ubicación**. Los almacenes pequeños (p. ej. Lince) funcionan porque caben en la URL.

## Plan de arreglo

Reemplazar el filtro masivo de IDs por un filtro server-side sobre la **ruta** de la ubicación, que PostgREST sí soporta vía embebido `!inner` + `like`.

### Cambio único: `src/components/transferencias/TransferenciaWizard.tsx`

1. **Obtener el nombre del almacén origen** (ya disponible vía `almacenes.find(a => a.id === origenId)?.nombre`). Pasarlo como prop `origenPath` a `SearchMode` y `LocationMode` (para el caso "almacén entero").

2. **`SearchMode` — reemplazar el cálculo de `ubicacionIdsBajoOrigen` y la query:**
   ```ts
   supabase
     .from("disfraces")
     .select("id, sku, nombre, talla, ubicacion_id, estado_alquiler, ubicaciones!inner(path)")
     .eq("activo", true)
     .like("ubicaciones.path", `${origenNombre}%`)
     .not("estado_alquiler", "in", "(alquilado,reservado,de_baja)")
     .order("sku")
     .limit(50)
   ```
   Eliminar el `useMemo` que arma los 1 520 IDs (ya no se necesita).

3. **`LocationMode` — mismo patrón pero anclado al nodo seleccionado:**
   - Tomar `selectedPath` del nodo elegido (ya está en `opciones`).
   - Sustituir el cálculo recursivo de `descendants` y el `.in(...)` por:
     ```ts
     .like("ubicaciones.path", `${selectedPath}%`)
     ```
   - Si `selected` es el almacén entero, usar `origenNombre`.

4. **Escapado seguro:** envolver con un helper que escape `%`, `_` y `,` (PostgREST usa `,` como separador). En la práctica los `path` no contienen `%`/`_`, pero añadimos `replace(/[%_,]/g, "\\$&")` para robustez.

5. **Sin cambios** en el `ScanMode` (resuelve por SKU/UUID exacto) ni en la validación `findAlmacenRoot` del cliente al agregar al carrito — esa sigue siendo defensa correcta.

### Verificación

- Abrir el wizard, origen = Breña, pestaña Buscar (sin texto) → debe listar 50 disfraces, incluyendo SKUs altos como `DJ-000659`.
- Escribir `659` → aparece DJ-000659.
- Pestaña Por ubicación → seleccionar `Almacén Principal (Breña) > TEMPORAL` → preview muestra a DJ-000659.
- Origen Lince (caso pequeño) sigue funcionando.

### Fuera de alcance

- No se tocan RLS, hooks, ni otros módulos.
- No se cambia el límite de 50 ni el orden por SKU.
