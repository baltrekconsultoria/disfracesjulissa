import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { toast } from "sonner";

export type OrdenLavanderiaEstado = "pendiente" | "en_proceso" | "completado";
export type OrdenLavanderiaPrioridad = "normal" | "urgente";

export interface OrdenLavanderia {
  id: string;
  disfraz_id: string;
  fecha_ingreso: string;
  fecha_salida_estimada: string | null;
  fecha_salida_real: string | null;
  estado: OrdenLavanderiaEstado;
  comentarios: string | null;
  prioridad: OrdenLavanderiaPrioridad;
  tipo_lavado: string | null;
  user_id: string;
  created_at: string;
  updated_at: string;
  disfraces?: { sku: string; nombre: string } | null;
}

export interface OrdenLavanderiaInsert {
  disfraz_id: string;
  fecha_ingreso?: string;
  fecha_salida_estimada?: string | null;
  comentarios?: string | null;
  prioridad?: OrdenLavanderiaPrioridad;
  tipo_lavado?: string | null;
}

export const LAVANDERIA_ESTADOS: { value: OrdenLavanderiaEstado; label: string }[] = [
  { value: "pendiente", label: "Pendiente" },
  { value: "en_proceso", label: "En Proceso" },
  { value: "completado", label: "Completado" },
];

export interface LavanderiaFetchParams {
  page: number;
  pageSize: number;
  estado?: OrdenLavanderiaEstado | "";
}

export function useLavanderia(params: LavanderiaFetchParams) {
  return useQuery({
    queryKey: ["lavanderia", params],
    queryFn: async () => {
      let query = supabase
        .from("ordenes_lavanderia")
        .select("*, disfraces(sku, nombre)", { count: "exact" });

      if (params.estado) {
        query = query.eq("estado", params.estado);
      }

      const from = params.page * params.pageSize;
      const to = from + params.pageSize - 1;

      const { data, error, count } = await query
        .order("created_at", { ascending: false })
        .range(from, to);

      if (error) throw error;
      return { data: data as OrdenLavanderia[], count: count ?? 0 };
    },
    placeholderData: (prev) => prev,
  });
}

export function useCreateOrdenLavanderia() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (orden: OrdenLavanderiaInsert) => {
      const { data, error } = await supabase
        .from("ordenes_lavanderia")
        .insert(orden as any)
        .select()
        .single();
      if (error) throw error;

      // Generate movement
      await supabase.from("movimientos").insert({
        disfraz_id: orden.disfraz_id,
        tipo: "envio_lavanderia",
        motivo: `Orden lavandería #${data.id.slice(0, 8)}`,
      } as any);

      // Update disfraz
      await supabase
        .from("disfraces")
        .update({ estado_general: "no_disponible" } as any)
        .eq("id", orden.disfraz_id);

      return data;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["lavanderia"] });
      qc.invalidateQueries({ queryKey: ["disfraces"] });
      qc.invalidateQueries({ queryKey: ["movimientos"] });
      toast.success("Enviado a lavandería");
    },
    onError: (e: Error) => toast.error("Error: " + e.message),
  });
}

export function useCompletarLavanderia() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, disfrazId, comentarios }: { id: string; disfrazId: string; comentarios?: string }) => {
      const updates: any = {
        estado: "completado",
        fecha_salida_real: new Date().toISOString(),
      };
      if (comentarios !== undefined) updates.comentarios = comentarios;

      const { error } = await supabase
        .from("ordenes_lavanderia")
        .update(updates)
        .eq("id", id);
      if (error) throw error;

      // Generate return movement
      await supabase.from("movimientos").insert({
        disfraz_id: disfrazId,
        tipo: "retorno_lavanderia",
        motivo: `Retorno lavandería #${id.slice(0, 8)}`,
      } as any);

      // Set disfraz back to disponible
      await supabase
        .from("disfraces")
        .update({ estado_general: "disponible" } as any)
        .eq("id", disfrazId);
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["lavanderia"] });
      qc.invalidateQueries({ queryKey: ["disfraces"] });
      qc.invalidateQueries({ queryKey: ["movimientos"] });
      toast.success("Orden de lavandería completada");
    },
    onError: (e: Error) => toast.error("Error: " + e.message),
  });
}
