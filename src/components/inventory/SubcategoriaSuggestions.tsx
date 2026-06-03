import { useEffect } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Sparkles, Loader2, Plus } from "lucide-react";
import { useSubcategoriaSuggestions } from "@/hooks/useSubcategoriaSuggestions";

interface Props {
  nombre: string;
  categoria: string;
  seleccionadas: string[];
  catalog: string[];
  onAdd: (valor: string) => void;
  onShown?: (valores: string[]) => void;
}

export default function SubcategoriaSuggestions({
  nombre, categoria, seleccionadas, catalog, onAdd, onShown,
}: Props) {
  const enabled = !!categoria && nombre.trim().length >= 4;
  const { sugerencias, loading, refetch } = useSubcategoriaSuggestions({ nombre, categoria, enabled });

  // Filter: only valid catalog entries not already selected
  const catalogSet = new Set(catalog);
  const visibles = sugerencias.filter((s) => catalogSet.has(s.valor) && !seleccionadas.includes(s.valor));

  useEffect(() => {
    if (visibles.length > 0) onShown?.(visibles.map((v) => v.valor));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visibles.map((v) => v.valor).join("|")]);

  if (!enabled) return null;

  return (
    <div className="mt-2 rounded-md border border-dashed border-border bg-muted/30 p-2">
      <div className="flex items-center justify-between gap-2 mb-1.5">
        <span className="text-xs text-muted-foreground flex items-center gap-1">
          <Sparkles className="h-3 w-3 text-primary" />
          {loading ? "Buscando sugerencias…" : visibles.length > 0 ? "Sugeridas" : "Sin sugerencias"}
        </span>
        <Button
          type="button"
          variant="ghost"
          size="sm"
          className="h-6 px-2 text-[11px]"
          onClick={() => refetch()}
          disabled={loading}
        >
          {loading ? <Loader2 className="h-3 w-3 animate-spin" /> : <><Sparkles className="h-3 w-3 mr-1" /> Sugerir con IA</>}
        </Button>
      </div>
      {visibles.length > 0 && (
        <div className="flex flex-wrap gap-1">
          {visibles.map((s) => {
            const baja = s.confianza < 0.4;
            return (
              <button
                key={s.valor}
                type="button"
                onClick={() => onAdd(s.valor)}
                title={s.razon ? `${Math.round(s.confianza * 100)}% — ${s.razon}` : `${Math.round(s.confianza * 100)}% (${s.fuente})`}
              >
                <Badge
                  variant="outline"
                  className={`gap-1 cursor-pointer hover:bg-primary hover:text-primary-foreground transition-colors text-xs ${baja ? "opacity-60" : ""}`}
                >
                  <Plus className="h-3 w-3" /> {s.valor}
                </Badge>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
