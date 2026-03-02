import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { toast } from "sonner";

export type OrdenTallerEstado = "pendiente" | "en_reparacion" | "completado";
export type OrdenTallerTipoTrabajo = "costura" | "parche" | "reemplazo" | "limpieza_profunda" | "otro";
export type OrdenTallerOrigen = "lavanderia" | "devolucion" | "inspeccion";

export interface OrdenTaller {
  id: string;
  disfraz_id: string;
  pieza_id: string | null;
  fecha_ingreso: string;
  fecha_salida_estimada: string | null;
  fecha_salida_real: string | null;
  estado: OrdenTallerEstado;
  tipo_trabajo: OrdenTallerTipoTrabajo;
  comentarios: string | null;
  costo: number | null;
  origen: OrdenTallerOrigen;
  user_id: string;
  created_at: string;
  updated_at: string;
  disfraces?: { sku: string; nombre: string } | null;
  piezas?: { nombre_pieza: string } | null;
}

export interface OrdenTallerInsert {
  disfraz_id: string;
  pieza_id?: string | null;
  fecha_ingreso?: string;
  fecha_salida_estimada?: string | null;
  tipo_trabajo?: OrdenTallerTipoTrabajo;
  comentarios?: string | null;
  costo?: number | null;
  origen?: OrdenTallerOrigen;
}

export const TALLER_ESTADOS: { value: OrdenTallerEstado; label: string }[] = [
  { value: "pendiente", label: "Pendiente" },
  { value: "en_reparacion", label: "En Reparación" },
  { value: "completado", label: "Completado" },
];

export const TALLER_TIPOS_TRABAJO: { value: OrdenTallerTipoTrabajo; label: string }[] = [
  { value: "costura", label: "Costura" },
  { value: "parche", label: "Parche" },
  { value: "reemplazo", label: "Reemplazo" },
  { value: "limpieza_profunda", label: "Limpieza Profunda" },
  { value: "otro", label: "Otro" },
];

export const TALLER_ORIGENES: { value: OrdenTallerOrigen; label: string }[] = [
  { value: "lavanderia", label: "Lavandería" },
  { value: "devolucion", label: "Devolución" },
  { value: "inspeccion", label: "Inspección" },
];

export interface TallerFetchParams {
  page: number;
  pageSize: number;
  estado?: OrdenTallerEstado | "";
}

export function useTaller(params: TallerFetchParams) {
  return useQuery({
    queryKey: ["taller", params],
    queryFn: async () => {
      let query = supabase
        .from("ordenes_taller")
        .select("*, disfraces(sku, nombre), piezas(nombre_pieza)", { count: "exact" });

      if (params.estado) {
        query = query.eq("estado", params.estado);
      }

      const from = params.page * params.pageSize;
      const to = from + params.pageSize - 1;

      const { data, error, count } = await query
        .order("created_at", { ascending: false })
        .range(from, to);

      if (error) throw error;
      return { data: data as OrdenTaller[], count: count ?? 0 };
    },
    placeholderData: (prev) => prev,
  });
}

export function useCreateOrdenTaller() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (orden: OrdenTallerInsert) => {
      const { data, error } = await supabase
        .from("ordenes_taller")
        .insert(orden as any)
        .select()
        .single();
      if (error) throw error;

      // Generate movement
      await supabase.from("movimientos").insert({
        disfraz_id: orden.disfraz_id,
        tipo: "envio_taller",
        motivo: `Orden taller #${data.id.slice(0, 8)}`,
      } as any);

      // Update pieza if specified
      if (orden.pieza_id) {
        await supabase
          .from("piezas")
          .update({ estado_pieza: "en_reparacion" } as any)
          .eq("id", orden.pieza_id);
      }

      // Update disfraz
      await supabase
        .from("disfraces")
        .update({ estado_general: "no_disponible" } as any)
        .eq("id", orden.disfraz_id);

      return data;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["taller"] });
      qc.invalidateQueries({ queryKey: ["disfraces"] });
      qc.invalidateQueries({ queryKey: ["movimientos"] });
      qc.invalidateQueries({ queryKey: ["piezas"] });
      toast.success("Enviado a taller");
    },
    onError: (e: Error) => toast.error("Error: " + e.message),
  });
}

export function useCompletarTaller() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, disfrazId, piezaId, comentarios }: { id: string; disfrazId: string; piezaId?: string | null; comentarios?: string }) => {
      const updates: any = {
        estado: "completado",
        fecha_salida_real: new Date().toISOString(),
      };
      if (comentarios !== undefined) updates.comentarios = comentarios;

      const { error } = await supabase
        .from("ordenes_taller")
        .update(updates)
        .eq("id", id);
      if (error) throw error;

      // Generate return movement
      await supabase.from("movimientos").insert({
        disfraz_id: disfrazId,
        tipo: "retorno_taller",
        motivo: `Retorno taller #${id.slice(0, 8)}`,
      } as any);

      // Update pieza back to ok
      if (piezaId) {
        await supabase
          .from("piezas")
          .update({ estado_pieza: "ok" } as any)
          .eq("id", piezaId);
      }

      // Recompute estado_general (trigger will handle it via piezas change)
      // But also set to disponible if no other issues
      await supabase
        .from("disfraces")
        .update({ estado_general: "disponible" } as any)
        .eq("id", disfrazId);
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["taller"] });
      qc.invalidateQueries({ queryKey: ["disfraces"] });
      qc.invalidateQueries({ queryKey: ["movimientos"] });
      qc.invalidateQueries({ queryKey: ["piezas"] });
      toast.success("Orden de taller completada");
    },
    onError: (e: Error) => toast.error("Error: " + e.message),
  });
}
