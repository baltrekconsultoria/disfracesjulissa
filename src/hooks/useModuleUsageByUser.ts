import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";

export interface ModuleUsageRow {
  user_id: string;
  nombre: string;
  altas: number;
  bajas: number;
  movimientos: number;
  alquileres: number;
  devoluciones: number;
  lavanderia: number;
  taller: number;
  total: number;
}

export interface ModuleUsageResponse {
  range: { from: string; to: string };
  rows: ModuleUsageRow[];
}

export function useModuleUsageByUser(from: Date, to: Date) {
  return useQuery({
    queryKey: ["module-usage-by-user", from.toISOString(), to.toISOString()],
    queryFn: async (): Promise<ModuleUsageResponse> => {
      const url = `${import.meta.env.VITE_SUPABASE_URL}/functions/v1/module-usage-by-user?from=${encodeURIComponent(from.toISOString())}&to=${encodeURIComponent(to.toISOString())}`;
      const session = (await supabase.auth.getSession()).data.session;
      const res = await fetch(url, {
        headers: {
          Authorization: `Bearer ${session?.access_token}`,
          apikey: import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY,
        },
      });
      if (!res.ok) throw new Error(`Error ${res.status}`);
      return res.json();
    },
    staleTime: 60_000,
  });
}
