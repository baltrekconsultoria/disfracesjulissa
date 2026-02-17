import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { toast } from "sonner";

export type DisfrazCategoria = "infantil" | "adulto" | "unisex" | "accesorios" | "otros";
export type DisfrazEstado = "disponible" | "alquilado" | "en_lavanderia" | "en_taller" | "dañado";

export interface Disfraz {
  id: string;
  codigo: string;
  nombre: string;
  categoria: DisfrazCategoria;
  talla: string | null;
  color_principal: string | null;
  descripcion: string | null;
  estado: DisfrazEstado;
  imagen_url: string | null;
  notas: string | null;
  activo: boolean;
  fecha_alta: string;
  fecha_baja: string | null;
  created_at: string;
  updated_at: string;
}

export type DisfrazInsert = Omit<Disfraz, "id" | "created_at" | "updated_at" | "fecha_alta" | "fecha_baja" | "activo">;

interface FetchParams {
  page: number;
  pageSize: number;
  search?: string;
  categoria?: DisfrazCategoria | "";
  estado?: DisfrazEstado | "";
  soloActivos?: boolean;
}

export function useDisfraces(params: FetchParams) {
  return useQuery({
    queryKey: ["disfraces", params],
    queryFn: async () => {
      let query = supabase
        .from("disfraces")
        .select("*", { count: "exact" });

      if (params.soloActivos !== false) {
        query = query.eq("activo", true);
      }
      if (params.search) {
        query = query.or(`codigo.ilike.%${params.search}%,nombre.ilike.%${params.search}%`);
      }
      if (params.categoria) {
        query = query.eq("categoria", params.categoria);
      }
      if (params.estado) {
        query = query.eq("estado", params.estado);
      }

      const from = params.page * params.pageSize;
      const to = from + params.pageSize - 1;

      const { data, error, count } = await query
        .order("created_at", { ascending: false })
        .range(from, to);

      if (error) throw error;
      return { data: data as Disfraz[], count: count ?? 0 };
    },
  });
}

export function useDisfraz(id: string | null) {
  return useQuery({
    queryKey: ["disfraz", id],
    enabled: !!id,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("disfraces")
        .select("*")
        .eq("id", id!)
        .single();
      if (error) throw error;
      return data as Disfraz;
    },
  });
}

export function useCreateDisfraz() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (disfraz: DisfrazInsert) => {
      const { data, error } = await supabase
        .from("disfraces")
        .insert(disfraz)
        .select()
        .single();
      if (error) throw error;
      return data;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["disfraces"] });
      toast.success("Disfraz registrado exitosamente");
    },
    onError: (e: Error) => {
      toast.error("Error al registrar: " + e.message);
    },
  });
}

export function useUpdateDisfraz() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, ...updates }: Partial<Disfraz> & { id: string }) => {
      const { data, error } = await supabase
        .from("disfraces")
        .update(updates)
        .eq("id", id)
        .select()
        .single();
      if (error) throw error;
      return data;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["disfraces"] });
      qc.invalidateQueries({ queryKey: ["disfraz"] });
      toast.success("Disfraz actualizado exitosamente");
    },
    onError: (e: Error) => {
      toast.error("Error al actualizar: " + e.message);
    },
  });
}

export function useSoftDeleteDisfraz() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase
        .from("disfraces")
        .update({ activo: false, fecha_baja: new Date().toISOString() })
        .eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["disfraces"] });
      toast.success("Disfraz dado de baja");
    },
    onError: (e: Error) => {
      toast.error("Error al dar de baja: " + e.message);
    },
  });
}

export function useReactivateDisfraz() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase
        .from("disfraces")
        .update({ activo: true, fecha_baja: null })
        .eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["disfraces"] });
      toast.success("Disfraz reactivado");
    },
    onError: (e: Error) => {
      toast.error("Error al reactivar: " + e.message);
    },
  });
}

export const CATEGORIAS: { value: DisfrazCategoria; label: string }[] = [
  { value: "infantil", label: "Infantil" },
  { value: "adulto", label: "Adulto" },
  { value: "unisex", label: "Unisex" },
  { value: "accesorios", label: "Accesorios" },
  { value: "otros", label: "Otros" },
];

export const ESTADOS: { value: DisfrazEstado; label: string }[] = [
  { value: "disponible", label: "Disponible" },
  { value: "alquilado", label: "Alquilado" },
  { value: "en_lavanderia", label: "En Lavandería" },
  { value: "en_taller", label: "En Taller" },
  { value: "dañado", label: "Dañado" },
];
