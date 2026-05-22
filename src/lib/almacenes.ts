import type { Ubicacion } from "@/hooks/useUbicaciones";

/**
 * Walk the ubicaciones tree from a leaf node up to find the root (tipo='almacen').
 * Returns null if the location is not found or has no almacen root.
 */
export function findAlmacenRoot(
  ubicaciones: Ubicacion[],
  ubicacionId: string | null | undefined
): Ubicacion | null {
  if (!ubicacionId) return null;
  const byId = new Map(ubicaciones.map((u) => [u.id, u]));
  let cur = byId.get(ubicacionId);
  while (cur) {
    if (cur.tipo === "almacen") return cur;
    if (!cur.parent_id) return null;
    cur = byId.get(cur.parent_id);
  }
  return null;
}

export function getAlmacenesRaiz(ubicaciones: Ubicacion[]): Ubicacion[] {
  return ubicaciones.filter((u) => u.tipo === "almacen" && u.activo);
}
