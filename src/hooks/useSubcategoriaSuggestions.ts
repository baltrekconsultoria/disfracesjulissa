import { useEffect, useRef, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { useDebounce } from "@/hooks/useDebounce";

export interface Sugerencia {
  valor: string;
  confianza: number;
  fuente: "heuristica" | "ia" | "ambas";
  razon?: string;
}

interface Params {
  nombre: string;
  categoria: string; // "vestuario" | "muñeco"
  enabled?: boolean;
}

export function useSubcategoriaSuggestions({ nombre, categoria, enabled = true }: Params) {
  const debounced = useDebounce(nombre, 500);
  const [sugerencias, setSugerencias] = useState<Sugerencia[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  const run = async (force_ai = false) => {
    if (!enabled || !categoria || !debounced || debounced.trim().length < 4) {
      setSugerencias([]);
      return;
    }
    abortRef.current?.abort();
    const ctrl = new AbortController();
    abortRef.current = ctrl;
    setLoading(true);
    setError(null);
    try {
      const { data, error } = await supabase.functions.invoke("suggest-subcategorias", {
        body: { nombre: debounced.trim(), categoria, force_ai },
      });
      if (ctrl.signal.aborted) return;
      if (error) throw error;
      setSugerencias(Array.isArray(data?.sugerencias) ? data.sugerencias : []);
    } catch (e: any) {
      if (!ctrl.signal.aborted) setError(e?.message ?? "Error");
    } finally {
      if (!ctrl.signal.aborted) setLoading(false);
    }
  };

  useEffect(() => {
    run(false);
    return () => abortRef.current?.abort();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [debounced, categoria, enabled]);

  return { sugerencias, loading, error, refetch: () => run(true) };
}
