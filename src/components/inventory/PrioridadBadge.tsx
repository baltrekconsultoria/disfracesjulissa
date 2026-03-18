import { Badge } from "@/components/ui/badge";
import { getPrioridadConfig, type OrdenPrioridad } from "@/lib/prioridad";

export default function PrioridadBadge({ prioridad }: { prioridad: OrdenPrioridad }) {
  const config = getPrioridadConfig(prioridad);
  return (
    <Badge variant="outline" className={config.color}>
      {config.label}
    </Badge>
  );
}
