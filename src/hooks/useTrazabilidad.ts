import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";

export interface TimelineEvent {
  id: string;
  fecha: string;
  tipo: string;
  modulo: "movimiento" | "alquiler" | "lavanderia" | "taller" | "auditoria";
  descripcion: string;
  usuario?: string;
  detalle?: string;
}

export function useTrazabilidad(disfrazId: string | null) {
  return useQuery({
    queryKey: ["trazabilidad", disfrazId],
    enabled: !!disfrazId,
    queryFn: async () => {
      const events: TimelineEvent[] = [];

      // Fetch movimientos
      const { data: movs } = await supabase
        .from("movimientos")
        .select("*")
        .eq("disfraz_id", disfrazId!)
        .order("created_at", { ascending: false });

      movs?.forEach((m: any) => {
        events.push({
          id: m.id,
          fecha: m.created_at,
          tipo: m.tipo,
          modulo: "movimiento",
          descripcion: `Movimiento: ${m.tipo.replace(/_/g, " ")}`,
          detalle: m.motivo || undefined,
        });
      });

      // Fetch alquileres
      const { data: alqs } = await supabase
        .from("alquileres")
        .select("*, clientes(nombre)")
        .eq("disfraz_id", disfrazId!)
        .order("created_at", { ascending: false });

      alqs?.forEach((a: any) => {
        events.push({
          id: a.id,
          fecha: a.fecha_salida,
          tipo: a.estado,
          modulo: "alquiler",
          descripcion: `Alquiler: ${a.estado} — Cliente: ${a.clientes?.nombre || "N/A"}`,
          detalle: a.notas || undefined,
        });
      });

      // Fetch lavandería
      const { data: lavs } = await supabase
        .from("ordenes_lavanderia")
        .select("*")
        .eq("disfraz_id", disfrazId!)
        .order("created_at", { ascending: false });

      lavs?.forEach((l: any) => {
        events.push({
          id: l.id,
          fecha: l.fecha_ingreso,
          tipo: l.estado,
          modulo: "lavanderia",
          descripcion: `Lavandería: ${l.estado} ${l.prioridad === "urgente" ? "⚡" : ""}`,
          detalle: l.comentarios || undefined,
        });
      });

      // Fetch taller
      const { data: talls } = await supabase
        .from("ordenes_taller")
        .select("*, piezas(nombre_pieza)")
        .eq("disfraz_id", disfrazId!)
        .order("created_at", { ascending: false });

      talls?.forEach((t: any) => {
        events.push({
          id: t.id,
          fecha: t.fecha_ingreso,
          tipo: t.estado,
          modulo: "taller",
          descripcion: `Taller: ${t.tipo_trabajo} — ${t.estado}${t.piezas?.nombre_pieza ? ` (${t.piezas.nombre_pieza})` : ""}`,
          detalle: t.comentarios || undefined,
        });
      });

      // Sort all by date descending
      events.sort((a, b) => new Date(b.fecha).getTime() - new Date(a.fecha).getTime());

      return events;
    },
  });
}

export function useBuscarDisfrazPorSku(sku: string | null) {
  return useQuery({
    queryKey: ["disfraz-por-sku", sku],
    enabled: !!sku && sku.length >= 3,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("disfraces")
        .select("id, sku, nombre, estado_general")
        .ilike("sku", `%${sku}%`)
        .limit(10);
      if (error) throw error;
      return data;
    },
  });
}
