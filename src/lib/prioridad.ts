export type OrdenPrioridad = "alta" | "media" | "baja";

export const PRIORIDADES: { value: OrdenPrioridad; label: string; color: string }[] = [
  { value: "alta", label: "Alta", color: "bg-destructive/10 text-destructive border-destructive/20" },
  { value: "media", label: "Media", color: "bg-warning/10 text-warning border-warning/20" },
  { value: "baja", label: "Baja", color: "bg-success/10 text-success border-success/20" },
];

export function getPrioridadConfig(prioridad: OrdenPrioridad) {
  return PRIORIDADES.find((p) => p.value === prioridad) ?? PRIORIDADES[1];
}
