import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { toast } from "sonner";

export type OrdenTallerEstado = "pendiente" | "en_reparacion" | "completado";
export type OrdenTallerTipoTrabajo = "costura" | "ajuste_talla" | "corte" | "reforzado" | "parche" | "cambio_cierre" | "cambio_botones" | "reparacion" | "reemplazo" | "reemplazo_piezas" | "reparacion_espuma" | "pegado" | "cambio_relleno" | "aplicacion_accesorios" | "decoracion" | "limpieza_profunda" | "otro";
export type OrdenTallerOrigen = "lavanderia" | "devolucion" | "inspeccion";

import { type OrdenPrioridad } from "@/lib/prioridad";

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
  comentarios_recepcion: string | null;
  comentarios_lavanderia: string | null;
  costo: number | null;
  origen: OrdenTallerOrigen;
  prioridad: OrdenPrioridad;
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
  prioridad?: OrdenPrioridad;
}

export const TALLER_ESTADOS: { value: OrdenTallerEstado; label: string }[] = [
  { value: "pendiente", label: "Pendiente" },
  { value: "en_reparacion", label: "En Reparación" },
  { value: "completado", label: "Completado" },
];

export const TALLER_TIPOS_TRABAJO: { value: OrdenTallerTipoTrabajo; label: string }[] = [
  { value: "costura", label: "Costura" },
  { value: "ajuste_talla", label: "Ajuste de talla" },
  { value: "corte", label: "Corte" },
  { value: "reforzado", label: "Reforzado" },
  { value: "parche", label: "Parche" },
  { value: "cambio_cierre", label: "Cambio de cierre" },
  { value: "cambio_botones", label: "Cambio de botones" },
  { value: "reparacion", label: "Reparación" },
  { value: "reemplazo", label: "Reemplazo" },
  { value: "reemplazo_piezas", label: "Reemplazo de piezas" },
  { value: "reparacion_espuma", label: "Reparación de espuma" },
  { value: "pegado", label: "Pegado" },
  { value: "cambio_relleno", label: "Cambio de relleno" },
  { value: "aplicacion_accesorios", label: "Aplicación de accesorios" },
  { value: "decoracion", label: "Decoración" },
  { value: "limpieza_profunda", label: "Limpieza profunda" },
  { value: "otro", label: "Otros" },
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
  disfrazId?: string;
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
      if (params.disfrazId) {
        query = query.eq("disfraz_id", params.disfrazId);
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

      await supabase.from("movimientos").insert({
        disfraz_id: orden.disfraz_id,
        tipo: "envio_taller",
        motivo: `Orden taller #${data.id.slice(0, 8)}`,
      } as any);

      if (orden.pieza_id) {
        await supabase
          .from("piezas")
          .update({ estado_pieza: "en_reparacion" } as any)
          .eq("id", orden.pieza_id);
      }

      // estado_alquiler managed by the workflow — no change needed here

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

export function useIniciarTaller() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase
        .from("ordenes_taller")
        .update({ estado: "en_reparacion" } as any)
        .eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["taller"] });
      toast.success("Reparación iniciada");
    },
    onError: (e: Error) => toast.error("Error: " + e.message),
  });
}

export function useCompletarTaller() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, disfrazId, piezaId, comentarios, costo, destino, prioridad, sku, tipoTrabajo }: {
      id: string;
      disfrazId: string;
      piezaId?: string | null;
      comentarios?: string;
      costo?: number | null;
      destino: "lavanderia" | "inventario";
      prioridad?: OrdenPrioridad;
      sku?: string;
      tipoTrabajo?: string;
    }) => {
      const updates: any = {
        estado: "completado",
        fecha_salida_real: new Date().toISOString(),
      };
      if (comentarios !== undefined) updates.comentarios = comentarios;
      if (costo !== undefined) updates.costo = costo;

      const { error } = await supabase
        .from("ordenes_taller")
        .update(updates)
        .eq("id", id);
      if (error) throw error;

      // Update pieza back to ok
      if (piezaId) {
        await supabase
          .from("piezas")
          .update({ estado_pieza: "ok" } as any)
          .eq("id", piezaId);
      }

      if (destino === "lavanderia") {
        const tipoLabel = tipoTrabajo || "reparación";
        const skuLabel = sku || "";
        const comentarioAuto = skuLabel
          ? `Reingreso post-taller (${tipoLabel}) — ${skuLabel}`
          : `Reingreso post-taller (${tipoLabel})`;
        // Create automatic laundry order
        await supabase.from("ordenes_lavanderia").insert({
          disfraz_id: disfrazId,
          comentarios: comentarioAuto,
          prioridad: prioridad ?? "media",
          origen: "taller",
        } as any);

        await supabase.from("movimientos").insert({
          disfraz_id: disfrazId,
          tipo: "envio_lavanderia",
          motivo: `Taller → lavandería #${id.slice(0, 8)}`,
        } as any);
        // Keep disfraz as no_disponible
      } else {
        // Return to inventory
        await supabase
          .from("disfraces")
          .update({ estado_alquiler: "disponible" } as any)
          .eq("id", disfrazId);

        await supabase.from("movimientos").insert({
          disfraz_id: disfrazId,
          tipo: "retorno_taller",
          motivo: `Retorno taller → inventario #${id.slice(0, 8)}`,
        } as any);
      }
    },
    onSuccess: (_, vars) => {
      qc.invalidateQueries({ queryKey: ["taller"] });
      qc.invalidateQueries({ queryKey: ["disfraces"] });
      qc.invalidateQueries({ queryKey: ["movimientos"] });
      qc.invalidateQueries({ queryKey: ["piezas"] });
      qc.invalidateQueries({ queryKey: ["lavanderia"] });
      toast.success(vars.destino === "lavanderia" ? "Enviado a lavandería" : "Reparación completada, disfraz disponible");
    },
    onError: (e: Error) => toast.error("Error: " + e.message),
  });
}
