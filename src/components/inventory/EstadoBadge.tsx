import { cn } from "@/lib/utils";
import type { DisfrazEstadoAlquiler } from "@/hooks/useDisfraces";

const ALQUILER_STYLES: Record<DisfrazEstadoAlquiler, string> = {
  nuevo: "bg-primary/15 text-primary border-primary/25",
  disponible: "bg-success/15 text-success border-success/25",
  alquilado: "bg-primary/15 text-primary border-primary/25",
  reservado: "bg-warning/15 text-warning border-warning/25",
  devuelto: "bg-muted-foreground/15 text-muted-foreground border-muted-foreground/25",
  observado: "bg-[hsl(30,80%,50%)]/15 text-[hsl(30,80%,50%)] border-[hsl(30,80%,50%)]/25",
  perdido: "bg-destructive/15 text-destructive border-destructive/25",
  vencido: "bg-destructive/15 text-destructive border-destructive/25",
  de_baja: "bg-muted/50 text-muted-foreground border-muted-foreground/20",
  dañado: "bg-destructive/15 text-destructive border-destructive/25",
  canje: "bg-[hsl(270,60%,55%)]/15 text-[hsl(270,60%,55%)] border-[hsl(270,60%,55%)]/25",
};

const ALQUILER_LABELS: Record<DisfrazEstadoAlquiler, string> = {
  nuevo: "Nuevo",
  disponible: "Disponible",
  alquilado: "Alquilado",
  reservado: "Reservado",
  devuelto: "Devuelto",
  observado: "Observado",
  perdido: "Perdido",
  vencido: "Vencido",
  de_baja: "De Baja",
  dañado: "Dañado",
  canje: "Canje",
};

export default function EstadoBadge({ estado }: { estado: DisfrazEstadoAlquiler }) {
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

// Keep backward-compatible export
export { EstadoBadge as EstadoAlquilerBadge };
