import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Badge } from "@/components/ui/badge";
import { ScrollArea } from "@/components/ui/scroll-area";
import { formatDistanceToNow } from "date-fns";
import { es } from "date-fns/locale";

interface Row {
  user_id: string;
  nombre: string;
  last_sign_in_at: string | null;
  dias_desde_ultimo: number | null;
}

function semaforo(dias: number | null) {
  if (dias === null) return { label: "Nunca", className: "bg-destructive text-destructive-foreground" };
  if (dias < 3) return { label: `${dias}d`, className: "bg-accent text-accent-foreground" };
  if (dias <= 7) return { label: `${dias}d`, className: "bg-yellow-500 text-white" };
  return { label: `${dias}d`, className: "bg-destructive text-destructive-foreground" };
}

export default function LastLoginTable({ rows }: { rows: Row[] }) {
  return (
    <ScrollArea className="h-[360px] rounded-md border">
      <Table>
        <TableHeader className="sticky top-0 bg-muted">
          <TableRow>
            <TableHead>Usuario</TableHead>
            <TableHead>Última actividad</TableHead>
            <TableHead className="text-right">Hace</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {rows.map((r) => {
            const s = semaforo(r.dias_desde_ultimo);
            return (
              <TableRow key={r.user_id}>
                <TableCell className="font-medium">{r.nombre}</TableCell>
                <TableCell className="text-sm text-muted-foreground">
                  {r.last_sign_in_at
                    ? formatDistanceToNow(new Date(r.last_sign_in_at), { addSuffix: true, locale: es })
                    : "Sin actividad"}
                </TableCell>
                <TableCell className="text-right">
                  <Badge className={s.className}>{s.label}</Badge>
                </TableCell>
              </TableRow>
            );
          })}
          {rows.length === 0 && (
            <TableRow>
              <TableCell colSpan={3} className="text-center text-muted-foreground py-8">
                Sin ingresos en el rango seleccionado
              </TableCell>
            </TableRow>
          )}
        </TableBody>
      </Table>
    </ScrollArea>
  );
}
