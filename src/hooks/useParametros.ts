import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";

/**
 * Reads a system parameter stored in taxonomias as tipo='parametro_sistema'
 * (parent_valor = key, valor = value). Returns the numeric/text value or fallback.
 */
export function useParametro(key: string, fallback: string) {
  return useQuery({
    queryKey: ["parametro_sistema", key],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("taxonomias")
        .select("valor")
        .eq("tipo", "parametro_sistema")
        .eq("parent_valor", key)
        .eq("activo", true)
        .maybeSingle();
      if (error) throw error;
      return (data?.valor as string) ?? fallback;
    },
    staleTime: 5 * 60 * 1000,
  });
}

export function useParametroNumero(key: string, fallback: number) {
  const q = useParametro(key, String(fallback));
  const n = Number(q.data);
  return { ...q, valor: isNaN(n) ? fallback : n };
}
