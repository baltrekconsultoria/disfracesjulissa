import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { toast } from "sonner";

export type AlquilerEstado = "reservado" | "activo" | "devuelto" | "vencido";

export interface Alquiler {
  id: string;
  disfraz_id: string;
  cliente_id: string;
  fecha_salida: string;
  fecha_devolucion_esperada: string | null;
  fecha_devolucion_real: string | null;
  estado: AlquilerEstado;
  monto: number | null;
  garantia: number | null;
  notas: string | null;
  user_id: string;
  created_at: string;
  updated_at: string;
  disfraces?: { sku: string; nombre: string } | null;
  clientes?: { nombre: string; dni: string | null } | null;
}

export interface AlquilerInsert {
  disfraz_id: string;
  cliente_id: string;
  fecha_salida?: string;
  fecha_devolucion_esperada?: string | null;
  monto?: number | null;
  garantia?: number | null;
  notas?: string | null;
}

export const ALQUILER_ESTADOS: { value: AlquilerEstado; label: string }[] = [
  { value: "reservado", label: "Reservado" },
  { value: "activo", label: "Activo" },
  { value: "devuelto", label: "Devuelto" },
  { value: "vencido", label: "Vencido" },
];

export interface AlquilerFetchParams {
  page: number;
  pageSize: number;
  estado?: AlquilerEstado | "";
  search?: string;
}

export function useAlquileres(params: AlquilerFetchParams) {
  return useQuery({
    queryKey: ["alquileres", params],
    queryFn: async () => {
      let query = supabase
        .from("alquileres")
        .select("*, disfraces(sku, nombre), clientes(nombre, dni)", { count: "exact" });

      if (params.estado) {
        query = query.eq("estado", params.estado);
      }

      const from = params.page * params.pageSize;
      const to = from + params.pageSize - 1;

      const { data, error, count } = await query
        .order("created_at", { ascending: false })
        .range(from, to);

      if (error) throw error;
      return { data: data as Alquiler[], count: count ?? 0 };
    },
    placeholderData: (prev) => prev,
  });
}

export function useCreateAlquiler() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (alquiler: AlquilerInsert) => {
      // Create the alquiler
      const { data, error } = await supabase
        .from("alquileres")
        .insert(alquiler as any)
        .select()
        .single();
      if (error) throw error;

      // Generate movement
      await supabase.from("movimientos").insert({
        disfraz_id: alquiler.disfraz_id,
        tipo: "salida",
        motivo: `Alquiler #${data.id.slice(0, 8)}`,
      } as any);

      // Update disfraz to no_disponible
      await supabase
        .from("disfraces")
        .update({ estado_general: "no_disponible" } as any)
        .eq("id", alquiler.disfraz_id);

      return data;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["alquileres"] });
      qc.invalidateQueries({ queryKey: ["disfraces"] });
      qc.invalidateQueries({ queryKey: ["movimientos"] });
      toast.success("Alquiler registrado");
    },
    onError: (e: Error) => toast.error("Error: " + e.message),
  });
}

export function useDevolucionAlquiler() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, disfrazId, fechaDevolucionReal, comentarios }: { id: string; disfrazId: string; fechaDevolucionReal?: string; comentarios?: string }) => {
      const { error } = await supabase
        .from("alquileres")
        .update({
          estado: "devuelto",
          fecha_devolucion_real: fechaDevolucionReal || new Date().toISOString(),
          notas: comentarios || null,
        } as any)
        .eq("id", id);
      if (error) throw error;

      // Generate return movement
      await supabase.from("movimientos").insert({
        disfraz_id: disfrazId,
        tipo: "entrada",
        motivo: `Devolución alquiler #${id.slice(0, 8)}${comentarios ? ` — ${comentarios}` : ""}`,
      } as any);

      // Keep disfraz as no_disponible until it passes through lavanderia
      // (do NOT set to disponible here)

      // Auto-create lavanderia order
      await supabase.from("ordenes_lavanderia").insert({
        disfraz_id: disfrazId,
        estado: "pendiente",
        prioridad: "normal",
        comentarios: comentarios || null,
      } as any);

      // Generate lavanderia movement
      await supabase.from("movimientos").insert({
        disfraz_id: disfrazId,
        tipo: "envio_lavanderia",
        motivo: `Auto desde devolución alquiler #${id.slice(0, 8)}`,
      } as any);
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["alquileres"] });
      qc.invalidateQueries({ queryKey: ["disfraces"] });
      qc.invalidateQueries({ queryKey: ["movimientos"] });
      toast.success("Devolución registrada");
    },
    onError: (e: Error) => toast.error("Error: " + e.message),
  });
}
