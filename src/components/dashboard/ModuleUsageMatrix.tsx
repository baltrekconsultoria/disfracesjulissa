import { Skeleton } from "@/components/ui/skeleton";
import {
  Table, TableBody, TableCell, TableHead, TableHeader, TableRow,
} from "@/components/ui/table";
import type { ModuleUsageRow } from "@/hooks/useModuleUsageByUser";

interface Props {
  rows: ModuleUsageRow[];
  isLoading?: boolean;
}

const COLS: Array<{ key: keyof ModuleUsageRow; label: string }> = [
  { key: "altas", label: "Altas" },
  { key: "bajas", label: "Bajas" },
  { key: "movimientos", label: "Movimientos" },
  { key: "alquileres", label: "Alquileres" },
  { key: "devoluciones", label: "Devoluciones" },
  { key: "lavanderia", label: "Lavandería" },
  { key: "taller", label: "Taller" },
];

export default function ModuleUsageMatrix({ rows, isLoading }: Props) {
  if (isLoading) return <Skeleton className="h-[300px] w-full" />;

  if (!rows.length) {
    return (
      <div className="h-[200px] flex items-center justify-center text-sm text-muted-foreground">
        Sin actividad de usuarios en el rango
      </div>
    );
  }

  const totals = COLS.reduce((acc, c) => {
    acc[c.key as string] = rows.reduce((s, r) => s + (r[c.key] as number), 0);
    return acc;
  }, {} as Record<string, number>);
  const grandTotal = rows.reduce((s, r) => s + r.total, 0);

  return (
    <div className="overflow-x-auto">
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead className="min-w-[180px]">Usuario</TableHead>
            {COLS.map((c) => (
              <TableHead key={c.key as string} className="text-right">
                {c.label}
              </TableHead>
            ))}
            <TableHead className="text-right font-semibold">Total</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {rows.map((r) => (
            <TableRow key={r.user_id}>
              <TableCell className="font-medium">{r.nombre}</TableCell>
              {COLS.map((c) => (
                <TableCell key={c.key as string} className="text-right tabular-nums">
                  {(r[c.key] as number) || <span className="text-muted-foreground">—</span>}
                </TableCell>
              ))}
              <TableCell className="text-right font-semibold tabular-nums">
                {r.total}
              </TableCell>
            </TableRow>
          ))}
          <TableRow className="bg-secondary/40 font-semibold">
            <TableCell>TOTAL</TableCell>
            {COLS.map((c) => (
              <TableCell key={c.key as string} className="text-right tabular-nums">
                {totals[c.key as string]}
              </TableCell>
            ))}
            <TableCell className="text-right tabular-nums">{grandTotal}</TableCell>
          </TableRow>
        </TableBody>
      </Table>
    </div>
  );
}
