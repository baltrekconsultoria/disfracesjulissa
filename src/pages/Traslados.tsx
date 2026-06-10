import { useState, useMemo } from "react";
import { useQueries } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import AppLayout from "@/components/layout/AppLayout";
import { Card, CardContent } from "@/components/ui/card";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Calendar } from "@/components/ui/calendar";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
  DropdownMenuSeparator,
} from "@/components/ui/dropdown-menu";
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import {
  Truck,
  ArrowRight,
  AlertCircle,
  Play,
  CheckCircle2,
  X,
  Eye,
  MoreVertical,
  Search,
  CalendarIcon,
  Info,
  RotateCcw,
} from "lucide-react";
import {
  useIniciarTraslado,
  useCancelarTraslado,
  useMarcarPreparado,
  useConfirmarLlegada,
  type Traslado,
  type TrasladoEstado,
} from "@/hooks/useTraslados";
import CompletarTrasladoDialog from "@/components/traslados/CompletarTrasladoDialog";
import TrasladoDetailDialog from "@/components/traslados/TrasladoDetailDialog";
import ComentarioPromptDialog from "@/components/traslados/ComentarioPromptDialog";
import { format, differenceInDays, subDays, startOfMonth, startOfDay, endOfDay } from "date-fns";
import { cn } from "@/lib/utils";

type VistaEstado = "pendiente" | "en_transito" | "recepcionado";

const VISTA_LABEL: Record<VistaEstado, string> = {
  pendiente: "Pendientes",
  en_transito: "En tránsito",
  recepcionado: "Recepcionados",
};

const VISTA_DB_STATES: Record<VistaEstado, TrasladoEstado[]> = {
  pendiente: ["pendiente", "preparado"],
  en_transito: ["en_transito", "en_destino"],
  recepcionado: ["recepcionado"],
};

const ESTADO_COLOR: Record<VistaEstado, string> = {
  pendiente: "bg-warning/10 text-warning border-warning/20",
  en_transito: "bg-info/10 text-info border-info/20",
  recepcionado: "bg-success/10 text-success border-success/20",
};

const KPI_COLOR: Record<VistaEstado, string> = {
  pendiente: "border-warning/30 hover:border-warning/60 data-[active=true]:bg-warning/10 data-[active=true]:border-warning",
  en_transito: "border-info/30 hover:border-info/60 data-[active=true]:bg-info/10 data-[active=true]:border-info",
  recepcionado: "border-success/30 hover:border-success/60 data-[active=true]:bg-success/10 data-[active=true]:border-success",
};

function dbToVista(estado: TrasladoEstado): VistaEstado | "cancelado" {
  if (estado === "cancelado") return "cancelado";
  if (estado === "recepcionado") return "recepcionado";
  if (estado === "en_transito" || estado === "en_destino") return "en_transito";
  return "pendiente";
}

function urgencyColor(fechaLimite: string) {
  const days = differenceInDays(new Date(fechaLimite), new Date());
  if (days < 0) return "border-l-destructive";
  if (days <= 1) return "border-l-warning";
  return "border-l-primary";
}

function Stepper({ vista }: { vista: VistaEstado }) {
  const orden: VistaEstado[] = ["pendiente", "en_transito", "recepcionado"];
  const idx = orden.indexOf(vista);
  return (
    <div className="flex items-center gap-0.5 flex-1 min-w-[60px]">
      {orden.map((e, i) => (
        <div
          key={e}
          className={`h-1 flex-1 rounded-full ${i <= idx ? "bg-primary" : "bg-muted"}`}
          title={VISTA_LABEL[e]}
        />
      ))}
    </div>
  );
}

type DateRange = { from: Date; to: Date; label: string };

function useTrasladosRange(range: DateRange) {
  const fromIso = startOfDay(range.from).toISOString();
  const toIso = endOfDay(range.to).toISOString();

  const queries = useQueries({
    queries: (["pendiente", "en_transito", "recepcionado"] as VistaEstado[]).map((vista) => ({
      queryKey: ["traslados", "vista", vista, fromIso, toIso],
      queryFn: async () => {
        const dbStates = VISTA_DB_STATES[vista];
        const dateField = vista === "recepcionado" ? "fecha_recepcion" : "fecha_solicitud";
        let q = supabase
          .from("traslados")
          .select(
            "*, disfraces(sku, nombre, imagen_url), almacen_origen:almacen_origen_id(nombre), almacen_destino:almacen_destino_id(nombre), ubicacion_destino_final:ubicacion_destino_final_id(nombre, path), alquileres!traslados_alquiler_id_fkey(numero_contrato, fecha_recoge, clientes(nombre))"
          )
          .in("estado", dbStates)
          .gte(dateField, fromIso)
          .lte(dateField, toIso)
          .order(vista === "recepcionado" ? "fecha_recepcion" : "fecha_limite", {
            ascending: vista !== "recepcionado",
          });
        const { data, error } = await q;
        if (error) throw error;
        const rows = (data ?? []) as any[];
        const ids = [
          ...new Set(
            rows
              .flatMap((r) => [
                r.solicitado_por,
                r.preparado_por,
                r.trasladado_por,
                r.recibido_en_destino_por,
                r.recepcionado_por,
              ])
              .filter(Boolean) as string[]
          ),
        ];
        let map: Record<string, string> = {};
        if (ids.length > 0) {
          const { data: profs } = await supabase
            .from("profiles")
            .select("id, nombre_completo")
            .in("id", ids);
          map = Object.fromEntries((profs ?? []).map((p: any) => [p.id, p.nombre_completo]));
        }
        return rows.map((r) => ({
          ...r,
          solicitante_profile: r.solicitado_por ? { nombre_completo: map[r.solicitado_por] ?? "—" } : null,
          preparador_profile: r.preparado_por ? { nombre_completo: map[r.preparado_por] ?? "—" } : null,
          trasladador_profile: r.trasladado_por ? { nombre_completo: map[r.trasladado_por] ?? "—" } : null,
          receptor_destino_profile: r.recibido_en_destino_por
            ? { nombre_completo: map[r.recibido_en_destino_por] ?? "—" }
            : null,
          recepcionador_profile: r.recepcionado_por
            ? { nombre_completo: map[r.recepcionado_por] ?? "—" }
            : null,
        })) as Traslado[];
      },
    })),
  });

  return {
    pendiente: queries[0].data ?? [],
    en_transito: queries[1].data ?? [],
    recepcionado: queries[2].data ?? [],
    isLoading: queries.some((q) => q.isLoading),
  };
}

type ActionDialog = { kind: "iniciar"; traslado: Traslado } | null;

function TrasladoCard({
  t,
  onRecepcionar,
  onVerDetalle,
  onAction,
}: {
  t: Traslado;
  onRecepcionar: (t: Traslado) => void;
  onVerDetalle: (t: Traslado) => void;
  onAction: (a: ActionDialog) => void;
}) {
  const cancelar = useCancelarTraslado();
  const vista = dbToVista(t.estado);
  const days = differenceInDays(new Date(t.fecha_limite), new Date());

  return (
    <Card className={`border-l-4 ${urgencyColor(t.fecha_limite)}`}>
      <CardContent className="p-3 space-y-1.5">
        {/* Línea 1 — SKU + Nombre + Badge */}
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0 flex-1">
            <div className="flex items-baseline gap-1.5">
              <span className="text-[11px] font-mono text-muted-foreground">{t.disfraces?.sku}</span>
            </div>
            <p className="text-sm font-medium truncate leading-tight">{t.disfraces?.nombre}</p>
          </div>
          {vista !== "cancelado" && (
            <Badge variant="outline" className={`${ESTADO_COLOR[vista]} text-[10px] shrink-0`}>
              {VISTA_LABEL[vista]}
            </Badge>
          )}
        </div>

        {/* Línea 2 — Ruta + contrato + cliente, una sola línea */}
        <div className="text-xs text-muted-foreground truncate flex items-center gap-1">
          <span className="font-medium text-foreground">{t.almacen_origen?.nombre}</span>
          <ArrowRight className="h-3 w-3 shrink-0" />
          <span className="font-medium text-foreground">{t.almacen_destino?.nombre}</span>
          {t.alquileres && (
            <>
              <span>·</span>
              <span className="truncate">
                <span className="font-mono">{t.alquileres.numero_contrato}</span>
                {t.alquileres.clientes?.nombre && ` · ${t.alquileres.clientes.nombre}`}
              </span>
            </>
          )}
        </div>

        {/* Línea 3 — Stepper + fecha límite */}
        <div className="flex items-center gap-2 pt-0.5">
          {vista !== "cancelado" && <Stepper vista={vista} />}
          <div className="text-[11px] text-muted-foreground flex items-center gap-1 shrink-0">
            <CalendarIcon className="h-3 w-3" />
            <b className={days < 0 ? "text-destructive" : days <= 1 ? "text-warning" : "text-foreground"}>
              {format(new Date(t.fecha_limite), "dd/MM")}
            </b>
            {days < 0 && <span className="text-destructive">({Math.abs(days)}d)</span>}
            {days >= 0 && days <= 2 && <span>(en {days}d)</span>}
          </div>
        </div>

        {/* Acciones */}
        <div className="flex gap-1.5 pt-1.5">
          {vista === "pendiente" && (
            <Button
              size="sm"
              className="flex-1 h-7 text-xs"
              onClick={() => onAction({ kind: "iniciar", traslado: t })}
            >
              <Play className="h-3 w-3 mr-1" /> Iniciar
            </Button>
          )}
          {vista === "en_transito" && (
            <Button size="sm" className="flex-1 h-7 text-xs" onClick={() => onRecepcionar(t)}>
              <CheckCircle2 className="h-3 w-3 mr-1" /> Recepcionar
            </Button>
          )}
          {(vista === "recepcionado" || vista === "cancelado") && (
            <Button
              size="sm"
              variant="outline"
              className="flex-1 h-7 text-xs"
              onClick={() => onVerDetalle(t)}
            >
              <Eye className="h-3 w-3 mr-1" /> Ver detalle
            </Button>
          )}

          {vista !== "recepcionado" && vista !== "cancelado" && (
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button size="sm" variant="outline" className="h-7 w-7 p-0">
                  <MoreVertical className="h-3.5 w-3.5" />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="bg-popover z-50">
                <DropdownMenuItem onClick={() => onVerDetalle(t)}>
                  <Eye className="h-3.5 w-3.5 mr-2" /> Ver detalle
                </DropdownMenuItem>
                <DropdownMenuSeparator />
                <DropdownMenuItem
                  className="text-destructive focus:text-destructive"
                  onClick={() => cancelar.mutate({ id: t.id })}
                >
                  <X className="h-3.5 w-3.5 mr-2" /> Cancelar traslado
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          )}
        </div>
      </CardContent>
    </Card>
  );
}

function presets(): DateRange[] {
  const now = new Date();
  return [
    { from: startOfDay(now), to: endOfDay(now), label: "Hoy" },
    { from: subDays(now, 6), to: now, label: "7 días" },
    { from: subDays(now, 29), to: now, label: "30 días" },
    { from: startOfMonth(now), to: now, label: "Este mes" },
  ];
}

export default function Traslados() {
  const [tab, setTab] = useState<VistaEstado>("pendiente");
  const [range, setRange] = useState<DateRange>(presets()[2]); // 30 días
  const [search, setSearch] = useState("");
  const [recepcionarTarget, setRecepcionarTarget] = useState<Traslado | null>(null);
  const [detalleTarget, setDetalleTarget] = useState<Traslado | null>(null);
  const [action, setAction] = useState<ActionDialog>(null);
  const [calOpen, setCalOpen] = useState(false);

  const { pendiente, en_transito, recepcionado, isLoading } = useTrasladosRange(range);

  const prepararM = useMarcarPreparado();
  const iniciarM = useIniciarTraslado();
  const llegadaM = useConfirmarLlegada();

  const counts = { pendiente: pendiente.length, en_transito: en_transito.length, recepcionado: recepcionado.length };

  const currentList = tab === "pendiente" ? pendiente : tab === "en_transito" ? en_transito : recepcionado;

  const filtered = useMemo(() => {
    if (!search.trim()) return currentList;
    const q = search.toLowerCase();
    return currentList.filter((t) =>
      [
        t.disfraces?.sku,
        t.disfraces?.nombre,
        t.alquileres?.numero_contrato,
        t.alquileres?.clientes?.nombre,
        t.almacen_origen?.nombre,
        t.almacen_destino?.nombre,
      ]
        .filter(Boolean)
        .some((s) => String(s).toLowerCase().includes(q))
    );
  }, [currentList, search]);

  const rangeLabel =
    range.label === "Personalizado"
      ? `${format(range.from, "dd/MM/yy")} – ${format(range.to, "dd/MM/yy")}`
      : range.label;

  return (
    <AppLayout>
      <TooltipProvider>
        <div className="p-6 space-y-4">
          {/* Header compacto */}
          <div className="flex items-center gap-2">
            <Truck className="h-6 w-6 text-primary" />
            <h1 className="text-2xl font-display font-bold">Traslados internos</h1>
            <Tooltip>
              <TooltipTrigger asChild>
                <button type="button" className="text-muted-foreground hover:text-foreground">
                  <Info className="h-4 w-4" />
                </button>
              </TooltipTrigger>
              <TooltipContent>
                <p className="text-xs max-w-xs">
                  Flujo: <b>Pendiente → En tránsito → Recepcionado</b>. Cada paso registra usuario,
                  fecha y comentario.
                </p>
              </TooltipContent>
            </Tooltip>
          </div>

          {/* Barra de filtros */}
          <div className="flex flex-wrap items-center gap-2">
            <Popover open={calOpen} onOpenChange={setCalOpen}>
              <PopoverTrigger asChild>
                <Button variant="outline" size="sm" className="h-9">
                  <CalendarIcon className="h-3.5 w-3.5 mr-2" />
                  {rangeLabel}
                </Button>
              </PopoverTrigger>
              <PopoverContent className="w-auto p-0 bg-popover z-50" align="start">
                <div className="p-2 flex flex-col gap-1 border-b">
                  {presets().map((p) => (
                    <Button
                      key={p.label}
                      variant={range.label === p.label ? "secondary" : "ghost"}
                      size="sm"
                      className="justify-start h-8"
                      onClick={() => {
                        setRange(p);
                        setCalOpen(false);
                      }}
                    >
                      {p.label}
                    </Button>
                  ))}
                </div>
                <Calendar
                  mode="range"
                  selected={{ from: range.from, to: range.to }}
                  onSelect={(r) => {
                    if (r?.from && r?.to) {
                      setRange({ from: r.from, to: r.to, label: "Personalizado" });
                    }
                  }}
                  numberOfMonths={2}
                  className={cn("p-3 pointer-events-auto")}
                />
              </PopoverContent>
            </Popover>

            <div className="relative flex-1 min-w-[200px] max-w-sm">
              <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-muted-foreground" />
              <Input
                placeholder="Buscar SKU, contrato, cliente…"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className="pl-8 h-9 text-sm"
              />
            </div>

            {(search || range.label === "Personalizado") && (
              <Button
                variant="ghost"
                size="sm"
                className="h-9"
                onClick={() => {
                  setSearch("");
                  setRange(presets()[2]);
                }}
              >
                <RotateCcw className="h-3.5 w-3.5 mr-1.5" /> Limpiar
              </Button>
            )}
          </div>

          {/* KPI chips */}
          <div className="grid grid-cols-3 gap-2">
            {(["pendiente", "en_transito", "recepcionado"] as VistaEstado[]).map((v) => (
              <button
                key={v}
                type="button"
                data-active={tab === v}
                onClick={() => setTab(v)}
                className={cn(
                  "rounded-lg border-2 bg-card p-3 text-left transition-all",
                  KPI_COLOR[v]
                )}
              >
                <p className="text-[11px] uppercase tracking-wide text-muted-foreground">
                  {VISTA_LABEL[v]}
                </p>
                <p className="text-2xl font-bold tabular-nums">{counts[v]}</p>
              </button>
            ))}
          </div>

          <Tabs value={tab} onValueChange={(v) => setTab(v as VistaEstado)}>
            <TabsList className="h-auto">
              <TabsTrigger value="pendiente">Pendientes ({counts.pendiente})</TabsTrigger>
              <TabsTrigger value="en_transito">En tránsito ({counts.en_transito})</TabsTrigger>
              <TabsTrigger value="recepcionado">Recepcionados ({counts.recepcionado})</TabsTrigger>
            </TabsList>

            <TabsContent value={tab} className="mt-3">
              {isLoading ? (
                <p className="text-sm text-muted-foreground py-8 text-center">Cargando…</p>
              ) : filtered.length === 0 ? (
                <Card>
                  <CardContent className="py-12 text-center text-muted-foreground">
                    <AlertCircle className="h-8 w-8 mx-auto mb-2 opacity-50" />
                    <p>
                      {search
                        ? "Sin resultados para la búsqueda."
                        : "Sin traslados en este rango de fechas."}
                    </p>
                  </CardContent>
                </Card>
              ) : (
                <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
                  {filtered.map((t) => (
                    <TrasladoCard
                      key={t.id}
                      t={t}
                      onRecepcionar={setRecepcionarTarget}
                      onVerDetalle={setDetalleTarget}
                      onAction={setAction}
                    />
                  ))}
                </div>
              )}
            </TabsContent>
          </Tabs>
        </div>

        <CompletarTrasladoDialog
          open={!!recepcionarTarget}
          onClose={() => setRecepcionarTarget(null)}
          traslado={recepcionarTarget}
        />

        <TrasladoDetailDialog
          open={!!detalleTarget}
          onClose={() => setDetalleTarget(null)}
          traslado={detalleTarget}
        />

        {action && (
          <ComentarioPromptDialog
            open={!!action}
            onClose={() => setAction(null)}
            title="Iniciar traslado"
            description="Confirma que el disfraz salió físicamente del almacén origen. Se marcará como En tránsito."
            confirmLabel="Iniciar traslado"
            pending={prepararM.isPending || iniciarM.isPending || llegadaM.isPending}
            onConfirm={async (comentario) => {
              const id = action.traslado.id;
              if (action.traslado.estado === "pendiente") {
                await prepararM.mutateAsync({ id, comentario });
              }
              await iniciarM.mutateAsync({ id, comentario });
            }}
          />
        )}
      </TooltipProvider>
    </AppLayout>
  );
}
