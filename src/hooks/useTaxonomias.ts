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

const TALLA_ADULTO_ORDER = ["XS", "S", "M", "L", "XL", "XXL", "XXXL"];

function sortTaxonomias(tipo: TaxonomiaTipo, parent: string | null | undefined, list: Taxonomia[]): Taxonomia[] {
  const arr = [...list];
  if (tipo === "talla" && parent === "adulto") {
    arr.sort((a, b) => {
      const ia = TALLA_ADULTO_ORDER.indexOf(a.valor.toUpperCase());
      const ib = TALLA_ADULTO_ORDER.indexOf(b.valor.toUpperCase());
      if (ia !== -1 && ib !== -1) return ia - ib;
      if (ia !== -1) return -1;
      if (ib !== -1) return 1;
      return a.valor.localeCompare(b.valor, "es", { numeric: true, sensitivity: "base" });
    });
  } else if (tipo === "talla" && parent === "niño") {
    arr.sort((a, b) => {
      const na = parseInt(a.valor, 10);
      const nb = parseInt(b.valor, 10);
      const aNum = !isNaN(na);
      const bNum = !isNaN(nb);
      if (aNum && bNum) return na - nb;
      if (aNum) return -1;
      if (bNum) return 1;
      return a.valor.localeCompare(b.valor, "es", { numeric: true, sensitivity: "base" });
    });
  } else {
    arr.sort((a, b) => a.valor.localeCompare(b.valor, "es", { numeric: true, sensitivity: "base" }));
  }
  return arr;
}

export function useTaxonomias(tipo: TaxonomiaTipo, opts: UseTaxonomiasOpts = {}) {
  const { parent, soloActivos = true } = opts;
  return useQuery({
    queryKey: ["taxonomias", tipo, parent ?? null, soloActivos],
    staleTime: 5 * 60 * 1000,
    gcTime: 30 * 60 * 1000,

    queryFn: async () => {
      let q = supabase.from("taxonomias").select("*").eq("tipo", tipo);
      if (soloActivos) q = q.eq("activo", true);
      if (parent !== undefined) {
        if (parent === null) q = q.is("parent_valor", null);
        else q = q.eq("parent_valor", parent);
      }
      const { data, error } = await q;
      if (error) throw error;
      return sortTaxonomias(tipo, parent, (data ?? []) as Taxonomia[]);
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
      qc.invalidateQueries({ queryKey: ["taxonomias"], refetchType: "active" });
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
      qc.invalidateQueries({ queryKey: ["taxonomias"], refetchType: "active" });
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
      qc.invalidateQueries({ queryKey: ["taxonomias"], refetchType: "active" });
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
      qc.invalidateQueries({ queryKey: ["taxonomias"], refetchType: "active" });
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
