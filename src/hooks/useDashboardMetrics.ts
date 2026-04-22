import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";

export interface DashboardMetrics {
  range: { from: string; to: string };
  usuarios_activos: { hoy: number; semana: number; mes: number };
  ultimo_ingreso: Array<{
    user_id: string;
    nombre: string;
    last_sign_in_at: string | null;
    dias_desde_ultimo: number | null;
  }>;
  actividad_por_usuario: Array<{ nombre: string; total: number }>;
  top_usuarios: Array<{ nombre: string; total: number }>;
  actividad_por_modulo: Array<{ modulo: string; total: number }>;
  volumen: {
    altas: number;
    bajas: number;
    movimientos: number;
    alquileres: number;
    devoluciones: number;
    ordenes_lavanderia: number;
    ordenes_taller: number;
  };
  hoy: {
    altas: number;
    bajas: number;
    movimientos: number;
  };
  serie_actividad: Array<{ fecha: string; total: number }>;
  serie_altas: Array<{ fecha: string; total: number }>;
  serie_bajas: Array<{ fecha: string; total: number }>;
  serie_movimientos: Array<{ fecha: string; total: number }>;
}

export function useDashboardMetrics(from: Date, to: Date) {
  return useQuery({
    queryKey: ["dashboard-metrics", from.toISOString(), to.toISOString()],
    queryFn: async (): Promise<DashboardMetrics> => {
      const { data, error } = await supabase.functions.invoke("dashboard-metrics", {
        body: null,
        method: "GET" as any,
        // pasar como query params
        headers: {},
      });
      // supabase.functions.invoke no soporta query params nativos,
      // así que llamamos directamente:
      if (error || !data) {
        const url = `${import.meta.env.VITE_SUPABASE_URL}/functions/v1/dashboard-metrics?from=${encodeURIComponent(from.toISOString())}&to=${encodeURIComponent(to.toISOString())}`;
        const session = (await supabase.auth.getSession()).data.session;
        const res = await fetch(url, {
          headers: {
            Authorization: `Bearer ${session?.access_token}`,
            apikey: import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY,
          },
        });
        if (!res.ok) throw new Error(`Error ${res.status}`);
        return res.json();
      }
      return data as DashboardMetrics;
    },
    staleTime: 60_000,
  });
}
