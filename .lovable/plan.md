## Problema

En `InventoryList.tsx` los filtros muestran "Todos / Todos / Talla.. / Almacén... / Subcategorías..." sin un rótulo visible. Cuando el usuario elige un valor, el placeholder ("Disfraz", "Estado") desaparece y queda solo "Todos", por lo que no se sabe a qué corresponde cada filtro. Además el selector de Ubicación carga cientos de cuartos en una lista plana sin buscador.

## Cambios (solo UI, frontend)

**Archivo:** `src/components/inventory/InventoryList.tsx`

### 1. Etiquetas visibles sobre cada filtro

Envolver cada control en un bloque con un `<Label>` pequeño (text-xs, text-muted-foreground) encima del trigger, para que siempre se lea la categoría aunque haya selección:

- **Categoría** → Select actual de `Disfraz`
- **Estado** → Select de Estado
- **Talla** → Input
- **Ubicación** → nuevo combobox (ver punto 2)
- **Subcategorías** → MultiSelect

Layout: `flex flex-wrap gap-3 items-end`; cada filtro `flex flex-col gap-1`. Mantiene el ancho actual de cada control y no toca la lógica.

### 2. Selector de Ubicación con búsqueda

Reemplazar el `<Select>` plano de Ubicación (líneas 401-409) por un **Combobox** (`Popover` + `Command` de shadcn, ambos ya en el proyecto):

- Trigger: `Button variant="outline"` que muestra el `path` seleccionado o "Todas".
- Contenido: `Command` con `CommandInput` (autofoco), `CommandList`, `CommandGroup`.
- Items: misma lista `cuartos` ya calculada. Filtrado por substring contra `path` (búsqueda libre, sirve para tipear "Lince Sección 2 Sector E", "Breña Bloque B", etc.).
- `CommandEmpty`: "Sin coincidencias".
- Item inicial "Todas las ubicaciones" para limpiar.
- Mantener `ubicacionFilter` state y `setPage(0)` igual.
- Virtualización no necesaria: `Command` filtra en cliente y solo renderiza coincidencias.

### 3. Botón "Limpiar" (opcional, pequeña mejora)

Ya existe `setTallaInput("");...` en la función reset (línea 323). No tocar — solo asegurar que el filtro de Ubicación lo limpia correctamente al usar el nuevo combobox.

## Fuera de alcance

- No se cambia la consulta ni el hook `useDisfraces`.
- No se cambia la columna de ubicación de la tabla.
- No se tocan permisos, RLS, ni la base de datos.

## Resultado visual

```text
[Buscar SKU…][Cam] | Categoría▼  Estado▼  Talla[ ]  Ubicación▼(buscable)  Subcategorías▼ | …
                     Todos        Todos    _       Todas                  _
```

Cada filtro siempre etiquetado, y la ubicación con buscador en vez de scroll de cientos de filas.
