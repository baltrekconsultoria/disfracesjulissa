import { cn } from "@/lib/utils";
import type { DisfrazEstado } from "@/hooks/useDisfraces";

const ESTADO_STYLES: Record<DisfrazEstado, string> = {
  disponible: "bg-success/15 text-success border-success/25",
  alquilado: "bg-info/15 text-info border-info/25",
  en_lavanderia: "bg-warning/15 text-warning border-warning/25",
  en_taller: "bg-accent/15 text-accent border-accent/25",
  "dañado": "bg-destructive/15 text-destructive border-destructive/25",
};

const ESTADO_LABELS: Record<DisfrazEstado, string> = {
  disponible: "Disponible",
  alquilado: "Alquilado",
  en_lavanderia: "En Lavandería",
  en_taller: "En Taller",
  "dañado": "Dañado",
};

export default function StatusBadge({ estado }: { estado: DisfrazEstado }) {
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
