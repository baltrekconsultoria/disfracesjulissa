

## Problem

The `useUbicaciones` hook fetches all active ubicaciones with a single `.select("*")` call, but Supabase has a **default limit of 1,000 rows**. The database now has **1,763 active records**. Since results are ordered by `path`, Piso 1 and Piso 4 (alphabetically after the Frontis entries) are beyond row 1,000 and get truncated.

## Solution

Modify `useUbicaciones` in `src/hooks/useUbicaciones.ts` to paginate through all rows or raise the limit. The simplest fix is to add `.range(0, 4999)` to the query to fetch up to 5,000 rows, which covers the current and foreseeable data volume.

### Changes

**`src/hooks/useUbicaciones.ts`** -- Add `.range(0, 4999)` to the query:

```typescript
const { data, error } = await supabase
  .from("ubicaciones")
  .select("*")
  .eq("activo", true)
  .order("path")
  .range(0, 4999);
```

This single-line addition will ensure all ubicaciones load, making Piso 1 and Piso 4 visible in the tree.

