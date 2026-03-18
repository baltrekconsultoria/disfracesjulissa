import { cn } from "@/lib/utils";
import type { DisfrazEstadoGeneral, DisfrazEstadoAlquiler } from "@/hooks/useDisfraces";
import { Info } from "lucide-react";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";

const ESTADO_STYLES: Record<DisfrazEstadoGeneral, string> = {
  disponible: "bg-success/15 text-success border-success/25",
  incompleto: "bg-warning/15 text-warning border-warning/25",
  no_disponible: "bg-accent/15 text-accent border-accent/25",
  baja: "bg-destructive/15 text-destructive border-destructive/25",
};

const ESTADO_LABELS: Record<DisfrazEstadoGeneral, string> = {
  disponible: "Disponible",
  incompleto: "Incompleto",
  no_disponible: "No Disponible",
  baja: "Baja",
};

export default function EstadoBadge({ estado }: { estado: DisfrazEstadoGeneral }) {
  return (
    <span
      className={cn(
        "inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-medium",
        ESTADO_STYLES[estado]
      )}
    >
      {ESTADO_LABELS[estado]}
    </span>
  );
}

// --- Estado Alquiler Badge ---

const ALQUILER_STYLES: Record<DisfrazEstadoAlquiler, string> = {
  disponible: "bg-success/15 text-success border-success/25",
  alquilado: "bg-primary/15 text-primary border-primary/25",
  reservado: "bg-warning/15 text-warning border-warning/25",
  devuelto: "bg-muted-foreground/15 text-muted-foreground border-muted-foreground/25",
  observado: "bg-[hsl(30,80%,50%)]/15 text-[hsl(30,80%,50%)] border-[hsl(30,80%,50%)]/25",
  perdido: "bg-destructive/15 text-destructive border-destructive/25",
  vencido: "bg-destructive/15 text-destructive border-destructive/25",
};

const ALQUILER_LABELS: Record<DisfrazEstadoAlquiler, string> = {
  disponible: "Disponible",
  alquilado: "Alquilado",
  reservado: "Reservado",
  devuelto: "Devuelto",
  observado: "Observado",
  perdido: "Perdido",
  vencido: "Vencido",
};

export function EstadoAlquilerBadge({ estado }: { estado: DisfrazEstadoAlquiler }) {
  return (
    <span
      className={cn(
        "inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-medium",
        ALQUILER_STYLES[estado]
      )}
    >
      {ALQUILER_LABELS[estado]}
    </span>
  );
}

export function EstadoInfoTooltip() {
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <button type="button" className="inline-flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground transition-colors">
          <Info className="h-3.5 w-3.5" />
          <span>¿Cómo se calcula?</span>
        </button>
      </TooltipTrigger>
      <TooltipContent side="bottom" className="max-w-xs text-xs leading-relaxed p-3">
        <p className="font-semibold mb-1.5">Estado General (calculado automáticamente)</p>
        <ul className="space-y-1 list-none">
          <li><span className="font-medium text-destructive">Baja</span> — El disfraz fue dado de baja (activo = false)</li>
          <li><span className="font-medium text-success">Disponible</span> — Todas las piezas están OK</li>
          <li><span className="font-medium text-warning">Incompleto</span> — Alguna pieza está Dañada o Perdida</li>
          <li><span className="font-medium text-accent">No Disponible</span> — Alguna pieza está En Reparación</li>
        </ul>
        <p className="mt-1.5 text-muted-foreground italic">Este valor no es editable. Se recalcula automáticamente al modificar piezas o dar de baja.</p>
      </TooltipContent>
    </Tooltip>
  );
}
