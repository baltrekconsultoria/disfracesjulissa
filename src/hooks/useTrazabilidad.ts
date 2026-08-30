import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";

export interface TimelineEvent {
  id: string;
  fecha: string;
  tipo: string;
  modulo: "movimiento" | "alquiler" | "lavanderia" | "taller";
  descripcion: string;
  usuario?: string;
  detalle?: string;
  esAutomatico: boolean;
  costo?: number;
}

export interface DisfrazResumen {
  estadoActual: string;
  totalAlquileres: number;
  totalReparaciones: number;
  ultimoMantenimiento: string | null;
}

const MOVIMIENTO_TITULOS: Record<string, string> = {
  entrada: "Entrada por devolución",
  salida: "Salida por alquiler",
  envio_lavanderia: "Envío a lavandería",
  retorno_lavanderia: "Retorno de lavandería → Inventario",
  envio_taller: "Envío a taller",
  retorno_taller: "Retorno de taller → Inventario",
  transferencia: "Transferencia de ubicación",
};

const ALQUILER_TITULOS: Record<string, string> = {
  reservado: "Reserva de alquiler",
  activo: "Alquiler activo",
  devuelto: "Devolución completada",
  vencido: "Alquiler vencido",
  observado: "Devolución con daños detectados",
};

const LAVANDERIA_TITULOS: Record<string, string> = {
  pendiente: "Pendiente de lavandería",
  en_proceso: "Lavado en proceso",
  completado: "Lavado completado",
};

const TALLER_TITULOS: Record<string, string> = {
  pendiente: "Pendiente de reparación",
  en_reparacion: "Reparación en proceso",
  completado: "Reparación completada",
};

function esEventoAutomatico(motivo?: string | null): boolean {
  if (!motivo) return false;
  const lower = motivo.toLowerCase();
  return lower.includes("auto") || lower.includes("desde taller") || lower.includes("desde lavandería") || lower.includes("automático");
}

async function resolveUserNames(userIds: string[]): Promise<Record<string, string>> {
  if (userIds.length === 0) return {};
  const { data: profiles } = await supabase
    .from("profiles")
    .select("id, nombre_completo")
    .in("id", userIds);
  if (!profiles) return {};
  return Object.fromEntries(profiles.map((p) => [p.id, p.nombre_completo]));
}

export function useTrazabilidad(disfrazId: string | null) {
  return useQuery({
    queryKey: ["trazabilidad", disfrazId],
    enabled: !!disfrazId,
    queryFn: async () => {
      const events: TimelineEvent[] = [];
      const allUserIds = new Set<string>();

      // Fetch movimientos
      const { data: movs } = await supabase
        .from("movimientos")
        .select("*")
        .eq("disfraz_id", disfrazId!)
        .order("created_at", { ascending: false });

      movs?.forEach((m: any) => {
        if (m.user_id) allUserIds.add(m.user_id);
        events.push({
          id: m.id,
          fecha: m.created_at,
          tipo: m.tipo,
          modulo: "movimiento",
          descripcion: MOVIMIENTO_TITULOS[m.tipo] || `Movimiento: ${m.tipo}`,
          detalle: m.motivo || undefined,
          esAutomatico: esEventoAutomatico(m.motivo),
        });
      });

      // Fetch alquileres
      const { data: alqs } = await supabase
        .from("alquileres")
        .select("*, contratos(cliente_nombre_snapshot)")
        .eq("disfraz_id", disfrazId!)
        .order("created_at", { ascending: false });

      alqs?.forEach((a: any) => {
        if (a.user_id) allUserIds.add(a.user_id);
        events.push({
          id: a.id,
          fecha: a.fecha_salida,
          tipo: a.estado,
          modulo: "alquiler",
          descripcion: ALQUILER_TITULOS[a.estado] || `Alquiler: ${a.estado}`,
          detalle: a.contratos?.cliente_nombre_snapshot ? `Cliente: ${a.contratos.cliente_nombre_snapshot}${a.notas ? ` — ${a.notas}` : ""}` : a.notas || undefined,
          esAutomatico: false,
          costo: a.monto || undefined,
        });
      });

      // Fetch lavandería
      const { data: lavs } = await supabase
        .from("ordenes_lavanderia")
        .select("*")
        .eq("disfraz_id", disfrazId!)
        .order("created_at", { ascending: false });

      lavs?.forEach((l: any) => {
        if (l.user_id) allUserIds.add(l.user_id);
        events.push({
          id: l.id,
          fecha: l.fecha_ingreso,
          tipo: l.estado,
          modulo: "lavanderia",
          descripcion: `${LAVANDERIA_TITULOS[l.estado] || `Lavandería: ${l.estado}`}${l.prioridad === "urgente" ? " ⚡" : ""}`,
          detalle: l.comentarios || undefined,
          esAutomatico: esEventoAutomatico(l.comentarios),
        });
      });

      // Fetch taller
      const { data: talls } = await supabase
        .from("ordenes_taller")
        .select("*, piezas(nombre_pieza)")
        .eq("disfraz_id", disfrazId!)
        .order("created_at", { ascending: false });

      talls?.forEach((t: any) => {
        if (t.user_id) allUserIds.add(t.user_id);
        const piezaInfo = t.piezas?.nombre_pieza ? ` (${t.piezas.nombre_pieza})` : "";
        events.push({
          id: t.id,
          fecha: t.fecha_ingreso,
          tipo: t.estado,
          modulo: "taller",
          descripcion: `${TALLER_TITULOS[t.estado] || `Taller: ${t.estado}`}${piezaInfo}`,
          detalle: t.comentarios || undefined,
          esAutomatico: esEventoAutomatico(t.comentarios),
          costo: t.costo || undefined,
        });
      });

      // Resolve user names
      const userMap = await resolveUserNames([...allUserIds]);

      // Assign user names to events that have user_id
      const allRaw = [...(movs || []), ...(alqs || []), ...(lavs || []), ...(talls || [])];
      const idToUserId = new Map<string, string>();
      allRaw.forEach((r: any) => { if (r.user_id) idToUserId.set(r.id, r.user_id); });

      events.forEach((e) => {
        const uid = idToUserId.get(e.id);
        if (uid && userMap[uid]) e.usuario = userMap[uid];
      });

      // Sort by date descending
      events.sort((a, b) => new Date(b.fecha).getTime() - new Date(a.fecha).getTime());

      return events;
    },
  });
}

export function useResumenDisfraz(disfrazId: string | null) {
  return useQuery({
    queryKey: ["resumen-disfraz", disfrazId],
    enabled: !!disfrazId,
    queryFn: async () => {
      // Get current state
      const { data: disfraz } = await supabase
        .from("disfraces")
        .select("estado_alquiler")
        .eq("id", disfrazId!)
        .single();

      // Count alquileres
      const { count: totalAlquileres } = await supabase
        .from("alquileres")
        .select("id", { count: "exact", head: true })
        .eq("disfraz_id", disfrazId!);

      // Count reparaciones
      const { count: totalReparaciones } = await supabase
        .from("ordenes_taller")
        .select("id", { count: "exact", head: true })
        .eq("disfraz_id", disfrazId!);

      // Last maintenance (last completed lavanderia or taller)
      const { data: lastLav } = await supabase
        .from("ordenes_lavanderia")
        .select("fecha_salida_real")
        .eq("disfraz_id", disfrazId!)
        .eq("estado", "completado")
        .order("fecha_salida_real", { ascending: false })
        .limit(1);

      const { data: lastTaller } = await supabase
        .from("ordenes_taller")
        .select("fecha_salida_real")
        .eq("disfraz_id", disfrazId!)
        .eq("estado", "completado")
        .order("fecha_salida_real", { ascending: false })
        .limit(1);

      const dates = [
        lastLav?.[0]?.fecha_salida_real,
        lastTaller?.[0]?.fecha_salida_real,
      ].filter(Boolean) as string[];

      const ultimoMantenimiento = dates.length > 0
        ? dates.sort((a, b) => new Date(b).getTime() - new Date(a).getTime())[0]
        : null;

      return {
        estadoActual: disfraz?.estado_alquiler || "desconocido",
        totalAlquileres: totalAlquileres || 0,
        totalReparaciones: totalReparaciones || 0,
        ultimoMantenimiento,
      } as DisfrazResumen;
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
        .select("id, sku, nombre, estado_alquiler")
        .ilike("sku", `%${sku}%`)
        .limit(10);
      if (error) throw error;
      return data;
    },
  });
}
