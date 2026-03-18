import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { toast } from "sonner";
import { type OrdenPrioridad } from "@/lib/prioridad";

export type AlquilerEstado = "reservado" | "activo" | "devuelto" | "vencido" | "observado" | "perdido";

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
  { value: "activo", label: "Alquilado" },
  { value: "reservado", label: "Reservado" },
  { value: "devuelto", label: "Devuelto" },
  { value: "observado", label: "Observado" },
  { value: "perdido", label: "Perdido" },
  { value: "vencido", label: "Vencido" },
];

export interface AlquilerFetchParams {
  page: number;
  pageSize: number;
  estado?: AlquilerEstado | "";
  search?: string;
  categoria?: "vestuario" | "muñeco" | "";
}

export interface PiezaInspeccion {
  id: string;
  estado: "ok" | "dañado";
  observacion?: string;
}

export function useAlquileres(params: AlquilerFetchParams) {
  return useQuery({
    queryKey: ["alquileres", params],
    queryFn: async () => {
      // If filtering by categoria, first get matching disfraz IDs
      let disfrazIds: string[] | null = null;
      if (params.categoria) {
        const { data: disfraces } = await supabase
          .from("disfraces")
          .select("id")
          .eq("categoria", params.categoria);
        disfrazIds = disfraces?.map((d) => d.id) ?? [];
        if (disfrazIds.length === 0) {
          return { data: [] as Alquiler[], count: 0 };
        }
      }

      let query = supabase
        .from("alquileres")
        .select("*, disfraces(sku, nombre), clientes(nombre, dni)", { count: "exact" });

      if (params.estado) {
        query = query.eq("estado", params.estado);
      }

      if (disfrazIds) {
        query = query.in("disfraz_id", disfrazIds);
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
      const { data, error } = await supabase
        .from("alquileres")
        .insert(alquiler as any)
        .select()
        .single();
      if (error) throw error;

      await supabase.from("movimientos").insert({
        disfraz_id: alquiler.disfraz_id,
        tipo: "salida",
        motivo: `Alquiler #${data.id.slice(0, 8)}`,
      } as any);

      await supabase
        .from("disfraces")
        .update({ estado_alquiler: "alquilado" } as any)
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
    mutationFn: async ({
      id,
      disfrazId,
      fechaDevolucionReal,
      comentarios,
      piezasInspeccion,
      cobroAdicional,
      prioridad,
    }: {
      id: string;
      disfrazId: string;
      fechaDevolucionReal?: string;
      comentarios?: string;
      piezasInspeccion?: PiezaInspeccion[];
      cobroAdicional?: number | null;
      prioridad?: OrdenPrioridad;
    }) => {
      // Determine if there are damages
      const hayDanos = piezasInspeccion?.some((p) => p.estado === "dañado") ?? false;
      const estadoAlquiler = hayDanos ? "observado" : "devuelto";

      // Build notes
      let notasFinales = comentarios || "";
      if (hayDanos && piezasInspeccion) {
        const dañadas = piezasInspeccion
          .filter((p) => p.estado === "dañado")
          .map((p) => `• ${p.observacion || "Dañado"}`)
          .join("\n");
        notasFinales += (notasFinales ? "\n" : "") + "DAÑOS:\n" + dañadas;
      }
      if (cobroAdicional && cobroAdicional > 0) {
        notasFinales += `\nCobro adicional: S/ ${cobroAdicional}`;
      }

      const { error } = await supabase
        .from("alquileres")
        .update({
          estado: estadoAlquiler,
          fecha_devolucion_real: fechaDevolucionReal || new Date().toISOString(),
          notas: notasFinales || null,
        } as any)
        .eq("id", id);
      if (error) throw error;

      // Update pieza states if inspection provided
      if (piezasInspeccion && piezasInspeccion.length > 0) {
        for (const pieza of piezasInspeccion) {
          await supabase
            .from("piezas")
            .update({
              estado_pieza: pieza.estado === "dañado" ? "dañado" : "ok",
              observaciones: pieza.observacion || null,
            } as any)
            .eq("id", pieza.id);
        }
      }

      // Generate return movement
      await supabase.from("movimientos").insert({
        disfraz_id: disfrazId,
        tipo: "entrada",
        motivo: `Devolución alquiler #${id.slice(0, 8)}${hayDanos ? " (con daños)" : ""}${comentarios ? ` — ${comentarios}` : ""}`,
      } as any);

      // Auto-create lavanderia order
      await supabase.from("ordenes_lavanderia").insert({
        disfraz_id: disfrazId,
        estado: "pendiente",
        prioridad: prioridad || (hayDanos ? "alta" : "media"),
        comentarios_recepcion: notasFinales || null,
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
      qc.invalidateQueries({ queryKey: ["piezas"] });
      toast.success("Devolución registrada");
    },
    onError: (e: Error) => toast.error("Error: " + e.message),
  });
}
