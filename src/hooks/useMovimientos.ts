import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";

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
  disfraces?: { sku: string; nombre: string; estado_alquiler: string } | null;
  ubicacion_origen?: { nombre: string; path: string } | null;
  ubicacion_destino?: { nombre: string; path: string } | null;
  profiles?: { nombre_completo: string } | null;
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

export const ESTADO_LABELS: Record<string, string> = {
  disponible: "Disponible",
  alquilado: "Alquilado",
  reservado: "Reservado",
  devuelto: "Devuelto",
  observado: "Observado",
  perdido: "Perdido",
  vencido: "Vencido",
};

export interface MovimientoFetchParams {
  page: number;
  pageSize: number;
  tipo?: MovimientoTipo | "";
  estadoAlquiler?: string;
  search?: string;
  mesAnio?: string; // "YYYY-MM"
}

export function useMovimientos(params: MovimientoFetchParams) {
  return useQuery({
    queryKey: ["movimientos", params],
    queryFn: async () => {
      let query = supabase
        .from("movimientos")
        .select(
          "*, disfraces(sku, nombre, estado_alquiler), ubicacion_origen:ubicaciones!movimientos_ubicacion_origen_id_fkey(nombre, path), ubicacion_destino:ubicaciones!movimientos_ubicacion_destino_id_fkey(nombre, path)",
          { count: "exact" }
        );

      if (params.tipo) {
        query = query.eq("tipo", params.tipo);
      }

      // Date range filter by month
      if (params.mesAnio) {
        const [year, month] = params.mesAnio.split("-").map(Number);
        const start = new Date(year, month - 1, 1).toISOString();
        const end = new Date(year, month, 0, 23, 59, 59, 999).toISOString();
        query = query.gte("created_at", start).lte("created_at", end);
      }

      const from = params.page * params.pageSize;
      const to = from + params.pageSize - 1;

      const { data, error, count } = await query
        .order("created_at", { ascending: false })
        .range(from, to);

      if (error) throw error;

      const rows = data as any[];

      // Client-side search and estado_alquiler filter
      let filtered = rows;
      if (params.search) {
        const s = params.search.toLowerCase();
        filtered = filtered.filter(
          (r) =>
            r.disfraces?.sku?.toLowerCase().includes(s) ||
            r.disfraces?.nombre?.toLowerCase().includes(s)
        );
      }
      if (params.estadoAlquiler) {
        filtered = filtered.filter(
          (r) => r.disfraces?.estado_alquiler === params.estadoAlquiler
        );
      }

      // Resolve user names
      const userIds = [...new Set(filtered.map((r) => r.user_id).filter(Boolean))] as string[];
      if (userIds.length > 0) {
        const { data: profiles } = await supabase
          .from("profiles")
          .select("id, nombre_completo")
          .in("id", userIds);
        if (profiles) {
          const map = Object.fromEntries(profiles.map((p) => [p.id, p.nombre_completo]));
          filtered.forEach((r) => {
            if (r.user_id && map[r.user_id]) {
              r.profiles = { nombre_completo: map[r.user_id] };
            }
          });
        }
      }

      return { data: filtered as Movimiento[], count: count ?? 0 };
    },
    placeholderData: (prev) => prev,
  });
}

export async function exportMovimientosCSV(params: Omit<MovimientoFetchParams, "page" | "pageSize">) {
  let query = supabase
    .from("movimientos")
    .select(
      "*, disfraces(sku, nombre, estado_alquiler), ubicacion_origen:ubicaciones!movimientos_ubicacion_origen_id_fkey(nombre), ubicacion_destino:ubicaciones!movimientos_ubicacion_destino_id_fkey(nombre)"
    );

  if (params.tipo) query = query.eq("tipo", params.tipo);
  if (params.mesAnio) {
    const [year, month] = params.mesAnio.split("-").map(Number);
    const start = new Date(year, month - 1, 1).toISOString();
    const end = new Date(year, month, 0, 23, 59, 59, 999).toISOString();
    query = query.gte("created_at", start).lte("created_at", end);
  }

  const { data, error } = await query.order("created_at", { ascending: false }).limit(5000);
  if (error) throw error;

  let rows = data as any[];
  if (params.search) {
    const s = params.search.toLowerCase();
    rows = rows.filter(
      (r) =>
        r.disfraces?.sku?.toLowerCase().includes(s) ||
        r.disfraces?.nombre?.toLowerCase().includes(s)
    );
  }

  // Resolve user names
  const userIds = [...new Set(rows.map((r) => r.user_id).filter(Boolean))] as string[];
  if (userIds.length > 0) {
    const { data: profiles } = await supabase
      .from("profiles")
      .select("id, nombre_completo")
      .in("id", userIds);
    if (profiles) {
      const map = Object.fromEntries(profiles.map((p) => [p.id, p.nombre_completo]));
      rows.forEach((r) => {
        if (r.user_id && map[r.user_id]) r.profiles = { nombre_completo: map[r.user_id] };
      });
    }
  }

  const tipoLabel = (t: string) => MOVIMIENTO_TIPOS.find((m) => m.value === t)?.label || t;
  const header = "Fecha,Tipo,Disfraz,SKU,Origen,Destino,Usuario,Estado";
  const csvRows = rows.map((r) =>
    [
      r.created_at,
      tipoLabel(r.tipo),
      `"${r.disfraces?.nombre || ""}"`,
      r.disfraces?.sku || "",
      `"${r.ubicacion_origen?.nombre || ""}"`,
      `"${r.ubicacion_destino?.nombre || ""}"`,
      `"${r.profiles?.nombre_completo || ""}"`,
      ESTADO_LABELS[r.disfraces?.estado_alquiler] || r.disfraces?.estado_alquiler || "",
    ].join(",")
  );

  const csv = [header, ...csvRows].join("\n");
  const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `movimientos_${new Date().toISOString().slice(0, 10)}.csv`;
  a.click();
  URL.revokeObjectURL(url);
}
