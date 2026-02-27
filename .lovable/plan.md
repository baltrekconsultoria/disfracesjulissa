

## Problema

En `UbicacionTreeSelect.tsx`, la línea 27 restringe la selección solo a nodos de tipo `"sector"`:

```typescript
const isCuarto = node.tipo === "sector";
```

Esto impide seleccionar bloques o secciones cuando no tienen hijos configurados. El usuario necesita poder seleccionar **cualquier nodo hoja** (sin hijos), independientemente de su tipo.

## Cambio

**`src/components/inventory/alta/UbicacionTreeSelect.tsx`** — Cambiar la lógica de selección para que un nodo sea seleccionable cuando **no tiene hijos** (es nodo hoja), en lugar de verificar si es tipo `"sector"`:

```typescript
// Línea 27: Reemplazar
const isCuarto = node.tipo === "sector";
// Por
const isLeaf = node.children.length === 0;
```

Y actualizar las referencias a `isCuarto` por `isLeaf` en las líneas 37-38 y 44:

- Línea 37-38: El estilo de cursor clickable se aplica a nodos hoja
- Línea 44: El click para seleccionar se aplica a nodos hoja

Esto permitirá seleccionar el último subnivel disponible: si un bloque no tiene secciones, se podrá seleccionar directamente; si tiene secciones pero no sectores, se selecciona la sección; y si tiene sectores, se selecciona el sector.

