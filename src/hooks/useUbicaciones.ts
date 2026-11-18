import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { toast } from "sonner";

export type UbicacionTipo = "almacen" | "piso" | "bloque" | "seccion" | "sector";

export interface Ubicacion {
  id: string;
  parent_id: string | null;
  tipo: UbicacionTipo;
  nombre: string;
  path: string;
  level: number;
  activo: boolean;
  created_at: string;
  updated_at: string;
}

export interface UbicacionInsert {
  nombre: string;
  tipo: UbicacionTipo;
  parent_id?: string | null;
}

export const UBICACION_TIPOS: { value: UbicacionTipo; label: string }[] = [
  { value: "almacen", label: "Almacén" },
  { value: "piso", label: "Piso" },
  { value: "bloque", label: "Bloque" },
  { value: "seccion", label: "Sección" },
  { value: "sector", label: "Sector" },
];

// Hierarchy rules: almacen > piso > bloque > seccion > sector
export const CHILD_TIPO: Record<UbicacionTipo, UbicacionTipo | null> = {
  almacen: "piso",
  piso: "bloque",
  bloque: "seccion",
  seccion: "sector",
  sector: null,
};

/** Ubicaciones asignables: activas y sin subniveles activos (misma regla que la base de datos). */
export function ubicacionesHoja<T extends { id: string; parent_id: string | null; tipo: string; activo?: boolean }>(list: T[]): T[] {
  const padres = new Set(list.filter((u) => u.activo !== false && u.parent_id).map((u) => u.parent_id as string));
  return list.filter((u) => u.activo !== false && u.tipo !== "almacen" && !padres.has(u.id));
}

export function useUbicaciones() {
  return useQuery({
    queryKey: ["ubicaciones"],
    staleTime: 5 * 60 * 1000,
    gcTime: 30 * 60 * 1000,
    queryFn: async () => {
      const allData: Ubicacion[] = [];
      let offset = 0;
      const batchSize = 1000;
      let hasMore = true;

      while (hasMore) {
        const { data, error } = await supabase
          .from("ubicaciones")
          .select("*")
          .eq("activo", true)
          .order("path")
          .range(offset, offset + batchSize - 1);
        if (error) throw error;
        if (data && data.length > 0) {
          allData.push(...(data as Ubicacion[]));
          offset += batchSize;
          hasMore = data.length === batchSize;
        } else {
          hasMore = false;
        }
      }
      return allData;
    },
  });
}


export function useCreateUbicacion() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (ubicacion: UbicacionInsert) => {
      const { data, error } = await supabase
        .from("ubicaciones")
        .insert(ubicacion)
        .select()
        .single();
      if (error) throw error;
      return data;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["ubicaciones"] });
      toast.success("Ubicación creada");
    },
    onError: (e: Error) => toast.error("Error: " + e.message),
  });
}

export function useUpdateUbicacion() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, ...updates }: Partial<Ubicacion> & { id: string }) => {
      const { data, error } = await supabase
        .from("ubicaciones")
        .update(updates)
        .eq("id", id)
        .select()
        .single();
      if (error) throw error;
      return data;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["ubicaciones"] });
      toast.success("Ubicación actualizada");
    },
    onError: (e: Error) => toast.error("Error: " + e.message),
  });
}

export function useSoftDeleteUbicacion() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase
        .from("ubicaciones")
        .update({ activo: false })
        .eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["ubicaciones"] });
      toast.success("Ubicación desactivada");
    },
    onError: (e: Error) => toast.error("Error: " + e.message),
  });
}

function naturalSort(a: string, b: string): number {
  return a.localeCompare(b, undefined, { numeric: true, sensitivity: 'base' });
}

/** Build tree structure from flat list */
export function buildTree(ubicaciones: Ubicacion[]): (Ubicacion & { children: Ubicacion[] })[] {
  const map = new Map<string, Ubicacion & { children: Ubicacion[] }>();
  const roots: (Ubicacion & { children: Ubicacion[] })[] = [];

  ubicaciones.forEach((u) => map.set(u.id, { ...u, children: [] }));
  ubicaciones.forEach((u) => {
    const node = map.get(u.id)!;
    if (u.parent_id && map.has(u.parent_id)) {
      map.get(u.parent_id)!.children.push(node);
    } else {
      roots.push(node);
    }
  });

  map.forEach((node) => {
    node.children.sort((a, b) => naturalSort(a.nombre, b.nombre));
  });
  roots.sort((a, b) => naturalSort(a.nombre, b.nombre));

  return roots;
}
