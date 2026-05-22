import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { toast } from "sonner";

export type TaxonomiaTipo =
  | "tipo_disfraz"
  | "categoria_vestuario"
  | "subcategoria_vestuario"
  | "categoria_muneco"
  | "subcategoria_muneco"
  | "temporada"
  | "talla"
  | "pieza"
  | "tipo_lavado";

export interface Taxonomia {
  id: string;
  tipo: TaxonomiaTipo;
  valor: string;
  parent_valor: string | null;
  orden: number;
  activo: boolean;
  created_by: string | null;
  created_at: string;
  updated_at: string;
}

export const TAXONOMIA_LABELS: Record<TaxonomiaTipo, string> = {
  tipo_disfraz: "Tipo de Disfraz",
  categoria_vestuario: "Categoría Vestuario",
  subcategoria_vestuario: "Subcategorías Vestuario",
  categoria_muneco: "Categoría Muñeco",
  subcategoria_muneco: "Subcategorías Muñeco",
  temporada: "Temporadas",
  talla: "Tallas",
  pieza: "Piezas",
  tipo_lavado: "Tipos de Lavado",
};

interface UseTaxonomiasOpts {
  parent?: string | null;
  soloActivos?: boolean;
}

export function useTaxonomias(tipo: TaxonomiaTipo, opts: UseTaxonomiasOpts = {}) {
  const { parent, soloActivos = true } = opts;
  return useQuery({
    queryKey: ["taxonomias", tipo, parent ?? null, soloActivos],
    staleTime: 5 * 60 * 1000,
    queryFn: async () => {
      let q = supabase.from("taxonomias").select("*").eq("tipo", tipo);
      if (soloActivos) q = q.eq("activo", true);
      if (parent !== undefined) {
        if (parent === null) q = q.is("parent_valor", null);
        else q = q.eq("parent_valor", parent);
      }
      const { data, error } = await q.order("orden").order("valor");
      if (error) throw error;
      return data as Taxonomia[];
    },
  });
}

/** Devuelve solo los valores (string[]) activos para un tipo (con opcional parent). */
export function useTaxonomiaValues(tipo: TaxonomiaTipo, parent?: string | null): string[] {
  const { data } = useTaxonomias(tipo, { parent, soloActivos: true });
  return (data ?? []).map((t) => t.valor);
}

export function useCreateTaxonomia() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (payload: {
      tipo: TaxonomiaTipo;
      valor: string;
      parent_valor?: string | null;
      orden?: number;
    }) => {
      const { data: userRes } = await supabase.auth.getUser();
      const { data, error } = await supabase
        .from("taxonomias")
        .insert({
          tipo: payload.tipo,
          valor: payload.valor.trim().toUpperCase(),
          parent_valor: payload.parent_valor ?? null,
          orden: payload.orden ?? 0,
          created_by: userRes?.user?.id ?? null,
        })
        .select()
        .single();
      if (error) throw error;
      return data;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["taxonomias"] });
      toast.success("Valor agregado");
    },
    onError: (e: any) => {
      if (e?.code === "23505") toast.error("Ese valor ya existe en esta lista.");
      else toast.error("Error: " + e.message);
    },
  });
}

export function useUpdateTaxonomia() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, ...updates }: Partial<Taxonomia> & { id: string }) => {
      const payload: any = { ...updates };
      if (typeof payload.valor === "string") payload.valor = payload.valor.trim().toUpperCase();
      const { data, error } = await supabase
        .from("taxonomias")
        .update(payload)
        .eq("id", id)
        .select()
        .single();
      if (error) throw error;
      return data;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["taxonomias"] });
      toast.success("Actualizado");
    },
    onError: (e: any) => {
      if (e?.code === "23505") toast.error("Ese valor ya existe en esta lista.");
      else toast.error("Error: " + e.message);
    },
  });
}

export function useToggleTaxonomia() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, activo }: { id: string; activo: boolean }) => {
      const { error } = await supabase.from("taxonomias").update({ activo }).eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["taxonomias"] });
    },
    onError: (e: Error) => toast.error("Error: " + e.message),
  });
}

export function useDeleteTaxonomia() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (id: string) => {
      const { data, error } = await supabase.rpc("delete_taxonomia_safe", { _id: id });
      if (error) throw error;
      return data as { deleted: boolean; count: number; reason?: string };
    },
    onSuccess: (res) => {
      qc.invalidateQueries({ queryKey: ["taxonomias"] });
      if (res.deleted) {
        toast.success("Valor eliminado");
      } else {
        toast.error(
          `No se puede eliminar: ${res.count} registro(s) usan este valor. Desactívalo para ocultarlo.`
        );
      }
    },
    onError: (e: Error) => toast.error("Error: " + e.message),
  });
}
