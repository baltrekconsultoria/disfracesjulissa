import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { ChevronDown, ChevronRight, ListChecks, Loader2 } from "lucide-react";
import { usePiezas } from "@/hooks/useDisfraces";

interface Props {
  disfrazId: string;
  /** Texto extra del item, ej "FALTA: Sombrero" o "RECEP: Sombrero roto" */
  observacion?: string | null;
  compact?: boolean;
}

/** Botón colapsable que muestra las piezas registradas de un disfraz (read-only). */
export default function DisfrazPiezasInline({ disfrazId, observacion, compact }: Props) {
  const [open, setOpen] = useState(false);
  const { data: piezas, isLoading } = usePiezas(open ? disfrazId : null);
  const count = piezas?.length;

  const obsParts = (observacion ?? "")
    .split("|")
    .map((s) => s.trim())
    .filter(Boolean);

  return (
    <div className="space-y-1">
      <Button
        type="button"
        variant="ghost"
        size="sm"
        onClick={() => setOpen((v) => !v)}
        className={`h-6 px-1.5 text-xs ${compact ? "" : "text-muted-foreground"}`}
      >
        {open ? <ChevronDown className="h-3 w-3 mr-1" /> : <ChevronRight className="h-3 w-3 mr-1" />}
        <ListChecks className="h-3 w-3 mr-1" />
        Piezas{count != null ? ` (${count})` : ""}
        {obsParts.length > 0 && (
          <Badge variant="outline" className="ml-1.5 h-4 text-[10px] bg-warning/10 text-warning border-warning/30">
            ⚠ {obsParts.length}
          </Badge>
        )}
      </Button>

      {open && (
        <div className="ml-5 border-l-2 border-muted pl-3 py-1 space-y-1">
          {isLoading && (
            <p className="text-[11px] text-muted-foreground flex items-center gap-1">
              <Loader2 className="h-3 w-3 animate-spin" /> Cargando…
            </p>
          )}
          {!isLoading && piezas?.length === 0 && (
            <p className="text-[11px] text-muted-foreground italic">Sin piezas registradas</p>
          )}
          {piezas?.map((p) => {
            const flagged = obsParts.some((o) =>
              o.toUpperCase().includes(p.nombre_pieza.toUpperCase())
            );
            return (
              <div
                key={p.id}
                className={`text-[11px] flex items-center gap-2 ${flagged ? "text-warning" : ""}`}
              >
                <span className="font-medium">{p.nombre_pieza}</span>
                <Badge variant="outline" className="h-4 text-[9px] uppercase">
                  {p.estado_pieza}
                </Badge>
                {p.observaciones && (
                  <span className="text-muted-foreground italic truncate">· {p.observaciones}</span>
                )}
              </div>
            );
          })}
          {obsParts.length > 0 && (
            <div className="mt-1.5 border-t pt-1.5 space-y-0.5">
              {obsParts.map((o, i) => (
                <p key={i} className="text-[10px] text-warning">⚠ {o}</p>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
