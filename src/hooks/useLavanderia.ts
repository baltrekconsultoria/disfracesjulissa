import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { toast } from "sonner";

export type OrdenLavanderiaEstado = "pendiente" | "en_proceso" | "completado";
import { type OrdenPrioridad } from "@/lib/prioridad";
export type OrdenLavanderiaPrioridad = OrdenPrioridad;
export type PiezaEstado = "ok" | "dañado" | "perdido" | "en_reparacion";
export type OrdenTallerTipoTrabajo = "costura" | "ajuste_talla" | "corte" | "reforzado" | "parche" | "cambio_cierre" | "cambio_botones" | "reparacion" | "reemplazo" | "reemplazo_piezas" | "reparacion_espuma" | "pegado" | "cambio_relleno" | "aplicacion_accesorios" | "decoracion" | "limpieza_profunda" | "otro";

export interface OrdenLavanderia {
  id: string;
  disfraz_id: string;
  fecha_ingreso: string;
  fecha_salida_estimada: string | null;
  fecha_salida_real: string | null;
  estado: OrdenLavanderiaEstado;
  comentarios: string | null;
  comentarios_recepcion: string | null;
  prioridad: OrdenLavanderiaPrioridad;
  tipo_lavado: string | null;
  origen: string | null;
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
  disfrazId?: string;
}

export async function fetchLavanderia(params: LavanderiaFetchParams) {
    let query = supabase
      .from("ordenes_lavanderia")
      .select("*, disfraces(sku, nombre)", { count: "exact" });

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
    return { data: data as OrdenLavanderia[], count: count ?? 0 };
}

export function useLavanderia(params: LavanderiaFetchParams) {
  return useQuery({
    queryKey: ["lavanderia", params],
    queryFn: () => fetchLavanderia(params),
    placeholderData: (prev) => prev,
  });
}

export function usePiezasByDisfraz(disfrazId: string | null) {
  return useQuery({
    queryKey: ["piezas", disfrazId],
    queryFn: async () => {
      if (!disfrazId) return [];
      const { data, error } = await supabase
        .from("piezas")
        .select("*")
        .eq("disfraz_id", disfrazId)
        .order("orden", { ascending: true });
      if (error) throw error;
      return data;
    },
    enabled: !!disfrazId,
  });
}

export function useCreateOrdenLavanderia() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (orden: OrdenLavanderiaInsert) => {
      // Evitar duplicados: si ya hay una orden abierta para este disfraz, reutilizarla
      const { data: abierta } = await supabase
        .from("ordenes_lavanderia")
        .select("*")
        .eq("disfraz_id", orden.disfraz_id)
        .in("estado", ["pendiente", "en_proceso"])
        .limit(1);
      if (abierta && abierta.length > 0) {
        return { ...(abierta[0] as any), _reused: true };
      }

      const { data, error } = await supabase
        .from("ordenes_lavanderia")
        .insert(orden as any)
        .select()
        .single();
      if (error) throw error;

      await supabase.from("movimientos").insert({
        disfraz_id: orden.disfraz_id,
        tipo: "envio_lavanderia",
        motivo: `Orden lavandería #${data.id.slice(0, 8)}`,
      } as any);

      // estado_alquiler managed by the workflow — no change needed here

      return data;
    },
    onSuccess: (res: any) => {
      qc.invalidateQueries({ queryKey: ["lavanderia"] });
      qc.invalidateQueries({ queryKey: ["disfraces"] });
      qc.invalidateQueries({ queryKey: ["movimientos"] });
      if (res?._reused) {
        toast.info("Este disfraz ya tenía una orden de lavandería abierta");
      } else {
        toast.success("Enviado a lavandería");
      }
    },
    onError: (e: Error) => toast.error("Error: " + e.message),
  });
}

export function useIniciarLavado() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase
        .from("ordenes_lavanderia")
        .update({ estado: "en_proceso" } as any)
        .eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["lavanderia"] });
      toast.success("Lavado iniciado");
    },
    onError: (e: Error) => toast.error("Error: " + e.message),
  });
}

export interface CompletarLavanderiaParams {
  id: string;
  disfrazId: string;
  destino: "inventario" | "taller";
  piezasActualizadas: { id: string; estado_pieza: PiezaEstado }[];
  comentarios: string;
  tipoTrabajo?: OrdenTallerTipoTrabajo;
  comentariosRecepcion?: string | null;
  prioridad?: OrdenPrioridad;
}

export function useCompletarLavanderia() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, disfrazId, destino, piezasActualizadas, comentarios, tipoTrabajo, comentariosRecepcion, prioridad }: CompletarLavanderiaParams) => {
      for (const p of piezasActualizadas) {
        await supabase
          .from("piezas")
          .update({ estado_pieza: p.estado_pieza } as any)
          .eq("id", p.id);
      }

      const updates: any = {
        estado: "completado",
        fecha_salida_real: new Date().toISOString(),
      };
      if (comentarios) updates.comentarios = comentarios;

      const { error } = await supabase
        .from("ordenes_lavanderia")
        .update(updates)
        .eq("id", id);
      if (error) throw error;

      if (destino === "inventario") {
        await supabase
          .from("disfraces")
          .update({ estado_alquiler: "disponible" } as any)
          .eq("id", disfrazId);

        await supabase.from("movimientos").insert({
          disfraz_id: disfrazId,
          tipo: "retorno_lavanderia",
          motivo: `Retorno lavandería → inventario #${id.slice(0, 8)}`,
        } as any);
      } else {
        const damagedPieza = piezasActualizadas.find(p => p.estado_pieza === "dañado" || p.estado_pieza === "perdido");
        await supabase.from("ordenes_taller").insert({
          disfraz_id: disfrazId,
          origen: "lavanderia",
          tipo_trabajo: tipoTrabajo || "otro",
          comentarios: null,
          comentarios_recepcion: comentariosRecepcion || null,
          comentarios_lavanderia: comentarios || null,
          pieza_id: damagedPieza?.id || null,
          prioridad: prioridad || "media",
        } as any);

        await supabase.from("movimientos").insert({
          disfraz_id: disfrazId,
          tipo: "envio_taller",
          motivo: `Lavandería → taller #${id.slice(0, 8)}`,
        } as any);
      }
    },
    onSuccess: (_, vars) => {
      qc.invalidateQueries({ queryKey: ["lavanderia"] });
      qc.invalidateQueries({ queryKey: ["disfraces"] });
      qc.invalidateQueries({ queryKey: ["movimientos"] });
      qc.invalidateQueries({ queryKey: ["piezas"] });
      qc.invalidateQueries({ queryKey: ["taller"] });
      toast.success(vars.destino === "inventario" ? "Enviado a inventario como disponible" : "Enviado a taller para reparación");
    },
    onError: (e: Error) => toast.error("Error: " + e.message),
  });
}
