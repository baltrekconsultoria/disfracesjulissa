import { cn } from "@/lib/utils";
import type { DisfrazCondicion } from "@/hooks/useDisfraces";

const CONDICION_STYLES: Record<DisfrazCondicion, string> = {
  nuevo: "bg-success/15 text-success border-success/25",
  bueno: "bg-info/15 text-info border-info/25",
  desgastado: "bg-warning/15 text-warning border-warning/25",
  "dañado": "bg-destructive/15 text-destructive border-destructive/25",
};

const CONDICION_LABELS: Record<DisfrazCondicion, string> = {
  nuevo: "Nuevo",
  bueno: "Bueno",
  desgastado: "Desgastado",
  "dañado": "Dañado",
};

export default function CondicionBadge({ condicion }: { condicion: DisfrazCondicion }) {
  return (
    <span
      className={cn(
        "inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-medium",
        CONDICION_STYLES[condicion]
      )}
    >
      {CONDICION_LABELS[condicion]}
    </span>
  );
}
