import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { toast } from "sonner";

export type MovimientoTipo =
  | "entrada"
  | "salida"
  | "transferencia"
  | "envio_lavanderia"
  | "retorno_lavanderia"
  | "envio_taller"
  | "retorno_taller";

export interface Movimiento {
  id: string;
  disfraz_id: string;
  tipo: MovimientoTipo;
  ubicacion_origen_id: string | null;
  ubicacion_destino_id: string | null;
  motivo: string | null;
  user_id: string;
  created_at: string;
  disfraces?: { sku: string; nombre: string } | null;
  ubicacion_origen?: { nombre: string; path: string } | null;
  ubicacion_destino?: { nombre: string; path: string } | null;
  profiles?: { nombre_completo: string } | null;
}

export interface MovimientoInsert {
  disfraz_id: string;
  tipo: MovimientoTipo;
  ubicacion_origen_id?: string | null;
  ubicacion_destino_id?: string | null;
  motivo?: string | null;
}

export const MOVIMIENTO_TIPOS: { value: MovimientoTipo; label: string }[] = [
  { value: "entrada", label: "Entrada" },
  { value: "salida", label: "Salida" },
  { value: "transferencia", label: "Transferencia" },
  { value: "envio_lavanderia", label: "Envío a Lavandería" },
  { value: "retorno_lavanderia", label: "Retorno de Lavandería" },
  { value: "envio_taller", label: "Envío a Taller" },
  { value: "retorno_taller", label: "Retorno de Taller" },
];

export interface MovimientoFetchParams {
  page: number;
  pageSize: number;
  tipo?: MovimientoTipo | "";
  disfrazId?: string;
  search?: string;
}

export function useMovimientos(params: MovimientoFetchParams) {
  return useQuery({
    queryKey: ["movimientos", params],
    queryFn: async () => {
      let query = supabase
        .from("movimientos")
        .select(
          "*, disfraces(sku, nombre), ubicacion_origen:ubicaciones!movimientos_ubicacion_origen_id_fkey(nombre, path), ubicacion_destino:ubicaciones!movimientos_ubicacion_destino_id_fkey(nombre, path)",
          { count: "exact" }
        );

      if (params.tipo) {
        query = query.eq("tipo", params.tipo);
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

      // Resolve user names
      const rows = data as any[];
      const userIds = [...new Set(rows.map((r) => r.user_id).filter(Boolean))] as string[];
      if (userIds.length > 0) {
        const { data: profiles } = await supabase
          .from("profiles")
          .select("id, nombre_completo")
          .in("id", userIds);
        if (profiles) {
          const map = Object.fromEntries(profiles.map((p) => [p.id, p.nombre_completo]));
          rows.forEach((r) => {
            if (r.user_id && map[r.user_id]) {
              r.profiles = { nombre_completo: map[r.user_id] };
            }
          });
        }
      }

      return { data: rows as Movimiento[], count: count ?? 0 };
    },
    placeholderData: (prev) => prev,
  });
}

export function useCreateMovimiento() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (mov: MovimientoInsert) => {
      const { data, error } = await supabase
        .from("movimientos")
        .insert(mov as any)
        .select()
        .single();
      if (error) throw error;
      return data;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["movimientos"] });
      toast.success("Movimiento registrado");
    },
    onError: (e: Error) => toast.error("Error: " + e.message),
  });
}
