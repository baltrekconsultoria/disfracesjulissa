import { useMemo, useState } from "react";
import AppLayout from "@/components/layout/AppLayout";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Skeleton } from "@/components/ui/skeleton";
import { Calendar } from "@/components/ui/calendar";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { CalendarIcon } from "lucide-react";
import { format } from "date-fns";
import { es } from "date-fns/locale";
import type { DateRange } from "react-day-picker";
import { cn } from "@/lib/utils";
import {
  Users, UserCheck, Activity, Package, TrendingDown,
  ArrowLeftRight, ShoppingCart, Sparkles, Wrench, RotateCcw,
} from "lucide-react";
import KpiCard from "@/components/dashboard/KpiCard";
import LastLoginTable from "@/components/dashboard/LastLoginTable";
import ActivityBarChart from "@/components/dashboard/ActivityBarChart";
import ActivityTrendChart from "@/components/dashboard/ActivityTrendChart";
import DailyOpsChart from "@/components/dashboard/DailyOpsChart";
import { useDashboardMetrics } from "@/hooks/useDashboardMetrics";
import { useModuleUsageByUser } from "@/hooks/useModuleUsageByUser";
import ModuleUsageMatrix from "@/components/dashboard/ModuleUsageMatrix";

type RangeKey = "today" | "week" | "month" | "custom";

function getPresetRange(key: Exclude<RangeKey, "custom">): { from: Date; to: Date } {
  const to = new Date();
  const from = new Date();
  if (key === "today") from.setHours(0, 0, 0, 0);
  if (key === "week") from.setDate(from.getDate() - 7);
  if (key === "month") from.setDate(from.getDate() - 30);
  return { from, to };
}

const MODULE_LABELS: Record<string, string> = {
  disfraces: "Inventario",
  movimientos: "Movimientos",
  alquileres: "Alquileres",
  ordenes_lavanderia: "Lavandería",
  ordenes_taller: "Taller",
  ubicaciones: "Ubicaciones",
  piezas: "Piezas",
  clientes: "Clientes",
};

export default function Usabilidad() {
  const [rangeKey, setRangeKey] = useState<RangeKey>("month");
  const [customRange, setCustomRange] = useState<DateRange | undefined>();
  const [pickerOpen, setPickerOpen] = useState(false);

  // Selector independiente para la matriz de uso por módulo
  const [moduleRangeKey, setModuleRangeKey] = useState<RangeKey>("month");
  const [moduleCustomRange, setModuleCustomRange] = useState<DateRange | undefined>();
  const [modulePickerOpen, setModulePickerOpen] = useState(false);

  const { from, to } = useMemo(() => {
    if (rangeKey === "custom" && customRange?.from) {
      const f = new Date(customRange.from);
      f.setHours(0, 0, 0, 0);
      const t = new Date(customRange.to ?? customRange.from);
      t.setHours(23, 59, 59, 999);
      return { from: f, to: t };
    }
    return getPresetRange(rangeKey === "custom" ? "month" : rangeKey);
  }, [rangeKey, customRange]);

  const { from: moduleFrom, to: moduleTo } = useMemo(() => {
    if (moduleRangeKey === "custom" && moduleCustomRange?.from) {
      const f = new Date(moduleCustomRange.from);
      f.setHours(0, 0, 0, 0);
      const t = new Date(moduleCustomRange.to ?? moduleCustomRange.from);
      t.setHours(23, 59, 59, 999);
      return { from: f, to: t };
    }
    return getPresetRange(moduleRangeKey === "custom" ? "month" : moduleRangeKey);
  }, [moduleRangeKey, moduleCustomRange]);

  const { data: moduleUsage, isLoading: moduleLoading } = useModuleUsageByUser(moduleFrom, moduleTo);

  const moduleRangeLabel = useMemo(() => {
    if (moduleRangeKey === "today") return "hoy";
    if (moduleRangeKey === "week") return "última semana";
    if (moduleRangeKey === "month") return "último mes";
    if (moduleCustomRange?.from && moduleCustomRange?.to) {
      return `${format(moduleCustomRange.from, "dd MMM", { locale: es })} – ${format(moduleCustomRange.to, "dd MMM", { locale: es })}`;
    }
    if (moduleCustomRange?.from) return format(moduleCustomRange.from, "dd MMM yyyy", { locale: es });
    return "rango personalizado";
  }, [moduleRangeKey, moduleCustomRange]);


  const { data, isLoading, error, refetch, isFetching } = useDashboardMetrics(from, to);

  const rangeLabel = useMemo(() => {
    if (rangeKey === "today") return "hoy";
    if (rangeKey === "week") return "última semana";
    if (rangeKey === "month") return "último mes";
    if (customRange?.from && customRange?.to) {
      return `${format(customRange.from, "dd MMM", { locale: es })} – ${format(customRange.to, "dd MMM", { locale: es })}`;
    }
    if (customRange?.from) return format(customRange.from, "dd MMM yyyy", { locale: es });
    return "rango personalizado";
  }, [rangeKey, customRange]);

  const moduloData = useMemo(
    () =>
      (data?.actividad_por_modulo ?? []).map((m) => ({
        modulo: MODULE_LABELS[m.modulo] ?? m.modulo,
        total: m.total,
      })),
    [data],
  );

  return (
    <AppLayout>
      <div className="space-y-6">
        {/* Header */}
        <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
          <div>
            <h1 className="font-display text-2xl font-bold text-foreground">USABILIDAD DEL APP</h1>
            <p className="text-sm text-muted-foreground">
              Indicadores de uso y volumen operativo del aplicativo
            </p>
          </div>
          <div className="flex items-center gap-2">
            <Tabs value={rangeKey} onValueChange={(v) => setRangeKey(v as RangeKey)}>
              <TabsList>
                <TabsTrigger value="today">Hoy</TabsTrigger>
                <TabsTrigger value="week">Semana</TabsTrigger>
                <TabsTrigger value="month">Mes</TabsTrigger>
                <TabsTrigger value="custom">Personalizado</TabsTrigger>
              </TabsList>
            </Tabs>

            {rangeKey === "custom" && (
              <Popover open={pickerOpen} onOpenChange={setPickerOpen}>
                <PopoverTrigger asChild>
                  <Button
                    variant="outline"
                    size="sm"
                    className={cn("justify-start text-left font-normal", !customRange?.from && "text-muted-foreground")}
                  >
                    <CalendarIcon className="mr-2 h-4 w-4" />
                    {customRange?.from ? (
                      customRange.to ? (
                        <>
                          {format(customRange.from, "dd MMM", { locale: es })} –{" "}
                          {format(customRange.to, "dd MMM yyyy", { locale: es })}
                        </>
                      ) : (
                        format(customRange.from, "dd MMM yyyy", { locale: es })
                      )
                    ) : (
                      <span>Elegir fechas</span>
                    )}
                  </Button>
                </PopoverTrigger>
                <PopoverContent className="w-auto p-0" align="end">
                  <Calendar
                    mode="range"
                    selected={customRange}
                    onSelect={(range) => {
                      setCustomRange(range);
                      if (range?.from && range?.to) setPickerOpen(false);
                    }}
                    numberOfMonths={2}
                    locale={es}
                    disabled={(d) => d > new Date()}
                    initialFocus
                    className={cn("p-3 pointer-events-auto")}
                  />
                </PopoverContent>
              </Popover>
            )}

            <Button variant="outline" size="sm" onClick={() => refetch()} disabled={isFetching}>
              {isFetching ? "Actualizando…" : "Actualizar"}
            </Button>
          </div>
        </div>

        {error && (
          <Card className="p-4 border-destructive/30 bg-destructive/10 text-destructive text-sm">
            Error cargando métricas: {(error as Error).message}
          </Card>
        )}

        {/* Sección 1 — Actividad de usuarios */}
        <section className="space-y-3">
          <h2 className="font-display text-lg font-semibold text-foreground">
            Actividad de usuarios
          </h2>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            {isLoading ? (
              <>
                <Skeleton className="h-24" />
                <Skeleton className="h-24" />
                <Skeleton className="h-24" />
              </>
            ) : (
              <>
                <KpiCard
                  label="Activos hoy"
                  value={data?.usuarios_activos.hoy ?? 0}
                  icon={UserCheck}
                  tone="primary"
                />
                <KpiCard
                  label="Activos esta semana"
                  value={data?.usuarios_activos.semana ?? 0}
                  icon={Users}
                  tone="accent"
                />
                <KpiCard
                  label="Activos este mes"
                  value={data?.usuarios_activos.mes ?? 0}
                  icon={Activity}
                />
              </>
            )}
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <Card className="p-4">
              <h3 className="text-sm font-semibold">Última actividad por usuario</h3>
              <p className="text-xs text-muted-foreground mb-3">Última acción operativa real (movimientos, alquileres, lavandería, taller, altas/bajas) en el rango seleccionado.</p>
              {isLoading ? (
                <Skeleton className="h-[360px] w-full" />
              ) : (
                <LastLoginTable rows={data?.ultimo_ingreso ?? []} />
              )}
            </Card>
            <Card className="p-4">
              <h3 className="text-sm font-semibold mb-3">
                Top 5 usuarios más activos ({rangeLabel})
              </h3>
              {isLoading ? (
                <Skeleton className="h-[320px] w-full" />
              ) : (data?.top_usuarios ?? []).length === 0 ? (
                <div className="h-[320px] flex items-center justify-center text-sm text-muted-foreground">
                  Sin actividad en el rango seleccionado
                </div>
              ) : (
                <ActivityBarChart
                  data={data?.top_usuarios ?? []}
                  xKey="nombre"
                  color="hsl(var(--primary))"
                />
              )}
            </Card>
          </div>

          <Card className="p-4">
            <h3 className="text-sm font-semibold mb-3">
              Actividad total por día ({rangeLabel})
            </h3>
            {isLoading ? (
              <Skeleton className="h-[260px] w-full" />
            ) : rangeKey === "today" ? (
              <div className="h-[160px] flex flex-col items-center justify-center">
                <div className="text-5xl font-bold text-primary">
                  {data?.serie_actividad?.[0]?.total ?? 0}
                </div>
                <div className="text-sm text-muted-foreground mt-2">
                  acciones registradas hoy
                </div>
              </div>
            ) : (
              <ActivityTrendChart data={data?.serie_actividad ?? []} />
            )}
          </Card>
        </section>

        {/* Sección 2 — Volumen operativo */}
        <section className="space-y-3">
          <h2 className="font-display text-lg font-semibold text-foreground">
            Volumen operativo
          </h2>
          <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-3">
            {isLoading ? (
              Array.from({ length: 6 }).map((_, i) => <Skeleton key={i} className="h-24" />)
            ) : (
              <>
                <KpiCard
                  label="Altas hoy"
                  value={data?.hoy.altas ?? 0}
                  icon={Package}
                  tone="primary"
                  subtitle={`Total rango: ${data?.volumen.altas ?? 0}`}
                  sparklineData={data?.serie_altas}
                  sparklineColor="hsl(var(--primary))"
                />
                <KpiCard
                  label="Bajas hoy"
                  value={data?.hoy.bajas ?? 0}
                  icon={TrendingDown}
                  tone="destructive"
                  subtitle={`Total rango: ${data?.volumen.bajas ?? 0}`}
                  sparklineData={data?.serie_bajas}
                  sparklineColor="hsl(var(--destructive))"
                />
                <KpiCard
                  label="Movimientos hoy"
                  value={data?.hoy.movimientos ?? 0}
                  icon={ArrowLeftRight}
                  subtitle={`Total rango: ${data?.volumen.movimientos ?? 0}`}
                  sparklineData={data?.serie_movimientos}
                  sparklineColor="hsl(var(--accent))"
                />
                <KpiCard label="Alquileres" value={data?.volumen.alquileres ?? 0} icon={ShoppingCart} tone="accent" hint="Total del rango" />
                <KpiCard label="Devoluciones" value={data?.volumen.devoluciones ?? 0} icon={RotateCcw} hint="Total del rango" />
                <KpiCard
                  label="Mantenimiento"
                  value={(data?.volumen.ordenes_lavanderia ?? 0) + (data?.volumen.ordenes_taller ?? 0)}
                  icon={Sparkles}
                  hint={`${data?.volumen.ordenes_lavanderia ?? 0} lav · ${data?.volumen.ordenes_taller ?? 0} tal`}
                />
              </>
            )}
          </div>

          <Card className="p-4">
            <h3 className="text-sm font-semibold mb-3">
              Tendencia diaria — Altas, Bajas y Movimientos
            </h3>
            {isLoading ? (
              <Skeleton className="h-[280px] w-full" />
            ) : (
              <DailyOpsChart
                altas={data?.serie_altas ?? []}
                bajas={data?.serie_bajas ?? []}
                movimientos={data?.serie_movimientos ?? []}
              />
            )}
          </Card>

          {/* Matriz de uso por usuario y módulo (selector independiente) */}
          <Card className="p-4">
            <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between mb-3">
              <div>
                <h3 className="text-sm font-semibold">
                  Uso por usuario y módulo ({moduleRangeLabel})
                </h3>
                <p className="text-xs text-muted-foreground">
                  Cantidad de veces que cada usuario usó cada módulo en el rango seleccionado
                </p>
              </div>
              <div className="flex items-center gap-2">
                <Tabs value={moduleRangeKey} onValueChange={(v) => setModuleRangeKey(v as RangeKey)}>
                  <TabsList>
                    <TabsTrigger value="today">Hoy</TabsTrigger>
                    <TabsTrigger value="week">Semana</TabsTrigger>
                    <TabsTrigger value="month">Mes</TabsTrigger>
                    <TabsTrigger value="custom">Personalizado</TabsTrigger>
                  </TabsList>
                </Tabs>
                {moduleRangeKey === "custom" && (
                  <Popover open={modulePickerOpen} onOpenChange={setModulePickerOpen}>
                    <PopoverTrigger asChild>
                      <Button
                        variant="outline"
                        size="sm"
                        className={cn("justify-start text-left font-normal", !moduleCustomRange?.from && "text-muted-foreground")}
                      >
                        <CalendarIcon className="mr-2 h-4 w-4" />
                        {moduleCustomRange?.from ? (
                          moduleCustomRange.to ? (
                            <>
                              {format(moduleCustomRange.from, "dd MMM", { locale: es })} –{" "}
                              {format(moduleCustomRange.to, "dd MMM yyyy", { locale: es })}
                            </>
                          ) : (
                            format(moduleCustomRange.from, "dd MMM yyyy", { locale: es })
                          )
                        ) : (
                          <span>Elegir fechas</span>
                        )}
                      </Button>
                    </PopoverTrigger>
                    <PopoverContent className="w-auto p-0" align="end">
                      <Calendar
                        mode="range"
                        selected={moduleCustomRange}
                        onSelect={(range) => {
                          setModuleCustomRange(range);
                          if (range?.from && range?.to) setModulePickerOpen(false);
                        }}
                        numberOfMonths={2}
                        locale={es}
                        disabled={(d) => d > new Date()}
                        initialFocus
                        className={cn("p-3 pointer-events-auto")}
                      />
                    </PopoverContent>
                  </Popover>
                )}
              </div>
            </div>
            <ModuleUsageMatrix rows={moduleUsage?.rows ?? []} isLoading={moduleLoading} />
          </Card>
        </section>

        {/* Sección 3 — Distribución del trabajo */}
        <section className="space-y-3">
          <h2 className="font-display text-lg font-semibold text-foreground">
            Distribución del trabajo
          </h2>
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <Card className="p-4">
              <h3 className="text-sm font-semibold mb-3">Actividades por módulo</h3>
              {isLoading ? (
                <Skeleton className="h-[320px] w-full" />
              ) : (
                <ActivityBarChart data={moduloData} xKey="modulo" color="hsl(var(--accent))" />
              )}
            </Card>
            <Card className="p-4">
              <h3 className="text-sm font-semibold mb-3">Actividades por usuario (rango)</h3>
              {isLoading ? (
                <Skeleton className="h-[320px] w-full" />
              ) : (
                <ActivityBarChart
                  data={(data?.actividad_por_usuario ?? []).slice(0, 10)}
                  xKey="nombre"
                  color="hsl(var(--primary))"
                />
              )}
            </Card>
          </div>
          <Card className="p-4 bg-secondary/40">
            <div className="flex items-center gap-3 text-sm text-muted-foreground">
              <Wrench className="h-4 w-4" />
              Órdenes de mantenimiento creadas en el rango:{" "}
              <span className="font-semibold text-foreground">
                {(data?.volumen.ordenes_lavanderia ?? 0) + (data?.volumen.ordenes_taller ?? 0)}
              </span>{" "}
              ({data?.volumen.ordenes_lavanderia ?? 0} lavandería · {data?.volumen.ordenes_taller ?? 0} taller)
            </div>
          </Card>
        </section>
      </div>
    </AppLayout>
  );
}
