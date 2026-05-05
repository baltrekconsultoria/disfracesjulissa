import {
  ResponsiveContainer,
  LineChart,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
} from "recharts";
import { useMemo } from "react";

interface DailySeries {
  fecha: string;
  total: number;
}

interface DailyOpsChartProps {
  altas: DailySeries[];
  bajas: DailySeries[];
  movimientos: DailySeries[];
}

export default function DailyOpsChart({ altas, bajas, movimientos }: DailyOpsChartProps) {
  const data = useMemo(() => {
    const map = new Map<string, { fecha: string; altas: number; bajas: number; movimientos: number }>();
    const ensure = (f: string) => {
      if (!map.has(f)) map.set(f, { fecha: f, altas: 0, bajas: 0, movimientos: 0 });
      return map.get(f)!;
    };
    altas.forEach((d) => (ensure(d.fecha).altas = d.total));
    bajas.forEach((d) => (ensure(d.fecha).bajas = d.total));
    movimientos.forEach((d) => (ensure(d.fecha).movimientos = d.total));
    return Array.from(map.values()).sort((a, b) => a.fecha.localeCompare(b.fecha));
  }, [altas, bajas, movimientos]);

  return (
    <div className="h-[280px] w-full">
      <ResponsiveContainer width="100%" height="100%">
        <LineChart data={data} margin={{ top: 8, right: 12, left: -12, bottom: 0 }}>
          <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" />
          <XAxis
            dataKey="fecha"
            tick={{ fontSize: 11, fill: "hsl(var(--muted-foreground))" }}
            tickFormatter={(v) => v.slice(5)}
          />
          <YAxis
            tick={{ fontSize: 11, fill: "hsl(var(--muted-foreground))" }}
            allowDecimals={false}
          />
          <Tooltip
            contentStyle={{
              background: "hsl(var(--popover))",
              border: "1px solid hsl(var(--border))",
              borderRadius: 6,
              fontSize: 12,
            }}
          />
          <Legend wrapperStyle={{ fontSize: 12 }} />
          <Line type="monotone" dataKey="altas" stroke="hsl(160 84% 39%)" strokeWidth={2.5} dot={{ r: 3 }} activeDot={{ r: 5 }} name="Altas" />
          <Line type="monotone" dataKey="bajas" stroke="hsl(0 84% 60%)" strokeWidth={2.5} dot={{ r: 3 }} activeDot={{ r: 5 }} name="Bajas" />
          <Line type="monotone" dataKey="movimientos" stroke="hsl(239 84% 67%)" strokeWidth={2.5} dot={{ r: 3 }} activeDot={{ r: 5 }} name="Movimientos" />
        </LineChart>
      </ResponsiveContainer>
    </div>
  );
}
