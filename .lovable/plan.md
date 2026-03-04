

## Plan: Optimizar vista del modulo Ubicaciones

El problema es que el arbol se expande completamente mostrando cientos de nodos (sectores) lo que hace la vista muy cargada. La solución es cambiar la estrategia de visualización:

### Cambios en `src/components/ubicaciones/UbicacionesTree.tsx`

1. **Colapsar por defecto**: Cambiar `useState(true)` a `useState(false)` en el `TreeItem` para que los nodos inicien colapsados en lugar de expandidos. Solo el primer nivel (almacenes) se verá al cargar.

2. **Sectores como grid compacto**: Cuando un nodo tipo `seccion` tiene hijos (sectores), en lugar de listarlos verticalmente como sub-items del arbol, mostrarlos en un grid horizontal compacto de badges/chips (ej. `A B C D E F`). Esto reduce drasticamente el espacio vertical.

3. **Contador de hijos**: En los nodos colapsados que tengan hijos, mostrar un badge con la cantidad (ej. "7 secciones", "6 sectores") para dar contexto sin expandir.

4. **ScrollArea**: Envolver el arbol en un `ScrollArea` con altura maxima para mejor control del scroll.

### Archivo afectado
- `src/components/ubicaciones/UbicacionesTree.tsx` -- toda la logica visual

