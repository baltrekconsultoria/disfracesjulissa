import { Card } from "@/components/ui/card";
import { cn } from "@/lib/utils";
import type { LucideIcon } from "lucide-react";
import { ResponsiveContainer, LineChart, Line, Tooltip } from "recharts";

interface SparkPoint {
  fecha: string;
  total: number;
}

interface KpiCardProps {
  label: string;
  value: number | string;
  hint?: string;
  subtitle?: string;
  icon?: LucideIcon;
  tone?: "default" | "primary" | "accent" | "destructive";
  sparklineData?: SparkPoint[];
  sparklineColor?: string;
}

const toneClasses: Record<NonNullable<KpiCardProps["tone"]>, string> = {
  default: "bg-card",
  primary: "bg-primary/10 border-primary/20",
  accent: "bg-accent/20 border-accent/40",
  destructive: "bg-destructive/10 border-destructive/20",
};

export default function KpiCard({
  label,
  value,
  hint,
  subtitle,
  icon: Icon,
  tone = "default",
  sparklineData,
  sparklineColor = "hsl(var(--primary))",
}: KpiCardProps) {
  return (
    <Card className={cn("p-4 flex flex-col gap-1 border", toneClasses[tone])}>
      <div className="flex items-center justify-between">
        <span className="text-xs font-medium uppercase tracking-wide text-muted-foreground">{label}</span>
        {Icon && <Icon className="h-4 w-4 text-muted-foreground" />}
      </div>
      <span className="font-display text-3xl font-bold text-foreground">{value}</span>
      {subtitle && <span className="text-xs text-muted-foreground">{subtitle}</span>}
      {hint && <span className="text-xs text-muted-foreground">{hint}</span>}
      {sparklineData && sparklineData.length > 1 && (
        <div className="h-10 mt-1 -mx-1">
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={sparklineData}>
              <Tooltip
                cursor={{ stroke: "hsl(var(--border))", strokeWidth: 1 }}
                contentStyle={{
                  background: "hsl(var(--popover))",
                  border: "1px solid hsl(var(--border))",
                  borderRadius: 6,
                  fontSize: 11,
                  padding: "4px 8px",
                }}
                labelFormatter={(l) => String(l)}
                formatter={(v: number) => [v, "Total"]}
              />
              <Line
                type="monotone"
                dataKey="total"
                stroke={sparklineColor}
                strokeWidth={2}
                dot={false}
                isAnimationActive={false}
              />
            </LineChart>
          </ResponsiveContainer>
        </div>
      )}
    </Card>
  );
}
