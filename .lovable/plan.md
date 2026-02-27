

## Problem

The tree sorts sections lexicographically by `path` (Sección 1, Sección 10, Sección 11... instead of Sección 1, Sección 2, Sección 3...). This is because the query uses `.order("path")` and path is text-based.

## Solution

Add a natural sort comparator to the `buildTree` function so that children are sorted numerically. This is a client-side fix — sort each node's children using a natural sort that extracts numbers from names.

### Changes

**File: `src/hooks/useUbicaciones.ts`**

1. Add a `naturalSort` helper function that compares strings by extracting numeric parts for proper numerical ordering.
2. Update `buildTree` to sort each node's `children` array and the `roots` array using this comparator.

```typescript
function naturalSort(a: string, b: string): number {
  return a.localeCompare(b, undefined, { numeric: true, sensitivity: 'base' });
}
```

Then in `buildTree`, after building the tree, sort children:
```typescript
map.forEach((node) => {
  node.children.sort((a, b) => naturalSort(a.nombre, b.nombre));
});
roots.sort((a, b) => naturalSort(a.nombre, b.nombre));
```

This ensures Sección 1, 2, 3... 9, 10, 11... in correct numerical order, and also sorts sectors (A, B, C...) and blocks alphabetically. No database changes needed.

