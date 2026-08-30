import { useState, useMemo } from "react";
import { useQueries } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import AppLayout from "@/components/layout/AppLayout";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Calendar } from "@/components/ui/calendar";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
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

type Vista = "todos" | "pendiente" | "en_transito" | "recepcionado";

const VISTA_LABEL: Record<Vista, string> = {
  todos: "Todos",
  pendiente: "Pendientes",
  en_transito: "En tránsito",
  recepcionado: "Recepcionados",
};

const VISTA_DB_STATES: Record<Exclude<Vista, "todos">, TrasladoEstado[]> = {
  pendiente: ["pendiente", "preparado"],
  en_transito: ["en_transito", "en_destino"],
  recepcionado: ["recepcionado"],
};

const CHIP_COLOR: Record<Vista, string> = {
  todos: "data-[active=true]:bg-foreground data-[active=true]:text-background",
  pendiente: "data-[active=true]:bg-warning/15 data-[active=true]:text-warning data-[active=true]:border-warning/50",
  en_transito: "data-[active=true]:bg-info/15 data-[active=true]:text-info data-[active=true]:border-info/50",
  recepcionado: "data-[active=true]:bg-success/15 data-[active=true]:text-success data-[active=true]:border-success/50",
};

const ESTADO_BADGE: Record<Exclude<Vista, "todos">, string> = {
  pendiente: "bg-warning/10 text-warning border-warning/20",
  en_transito: "bg-info/10 text-info border-info/20",
  recepcionado: "bg-success/10 text-success border-success/20",
};

function dbToVista(estado: TrasladoEstado): Exclude<Vista, "todos"> | "cancelado" {
  if (estado === "cancelado") return "cancelado";
  if (estado === "recepcionado") return "recepcionado";
  if (estado === "en_transito" || estado === "en_destino") return "en_transito";
  return "pendiente";
}

function urgencyBorder(fechaLimite: string) {
  const days = differenceInDays(new Date(fechaLimite), new Date());
  if (days < 0) return "border-l-destructive";
  if (days <= 1) return "border-l-warning";
  return "border-l-primary/40";
}

type DateRange = { from: Date; to: Date; label: string };

function useTrasladosRange(range: DateRange) {
  const fromIso = startOfDay(range.from).toISOString();
  const toIso = endOfDay(range.to).toISOString();

  const queries = useQueries({
    queries: (["pendiente", "en_transito", "recepcionado"] as Exclude<Vista, "todos">[]).map((vista) => ({
      queryKey: ["traslados", "vista", vista, fromIso, toIso],
      queryFn: async () => {
        const dbStates = VISTA_DB_STATES[vista];
        const dateField = vista === "recepcionado" ? "fecha_recepcion" : "fecha_solicitud";
        const { data, error } = await supabase
          .from("traslados")
          .select(
            "*, disfraces(sku, nombre, imagen_url), almacen_origen:ubicaciones!traslados_almacen_origen_id_fkey(nombre), almacen_destino:ubicaciones!traslados_almacen_destino_id_fkey(nombre), alquileres!traslados_alquiler_id_fkey(numero_contrato, fecha_recoge, contratos(cliente_nombre_snapshot))"
          )
          .in("estado", dbStates)
          .gte(dateField, fromIso)
          .lte(dateField, toIso)
          .order(vista === "recepcionado" ? "fecha_recepcion" : "fecha_limite", {
            ascending: vista !== "recepcionado",
          });
        if (error) throw error;
        return (data ?? []) as unknown as Traslado[];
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

function presets(): DateRange[] {
  const now = new Date();
  return [
    { from: startOfDay(now), to: endOfDay(now), label: "Hoy" },
    { from: subDays(now, 6), to: now, label: "7 días" },
    { from: subDays(now, 29), to: now, label: "30 días" },
    { from: startOfMonth(now), to: now, label: "Este mes" },
  ];
}

type ActionDialog = { kind: "iniciar"; traslado: Traslado } | null;

export default function Traslados() {
  const [tab, setTab] = useState<Vista>("todos");
  const [range, setRange] = useState<DateRange>(presets()[2]);
  const [search, setSearch] = useState("");
  const [recepcionarTarget, setRecepcionarTarget] = useState<Traslado | null>(null);
  const [detalleTarget, setDetalleTarget] = useState<Traslado | null>(null);
  const [action, setAction] = useState<ActionDialog>(null);
  const [calOpen, setCalOpen] = useState(false);

  const { pendiente, en_transito, recepcionado, isLoading } = useTrasladosRange(range);

  const prepararM = useMarcarPreparado();
  const iniciarM = useIniciarTraslado();
  const llegadaM = useConfirmarLlegada();
  const cancelar = useCancelarTraslado();

  const counts = {
    todos: pendiente.length + en_transito.length + recepcionado.length,
    pendiente: pendiente.length,
    en_transito: en_transito.length,
    recepcionado: recepcionado.length,
  };

  const all = useMemo(
    () => [...pendiente, ...en_transito, ...recepcionado],
    [pendiente, en_transito, recepcionado],
  );

  const currentList =
    tab === "todos" ? all : tab === "pendiente" ? pendiente : tab === "en_transito" ? en_transito : recepcionado;

  const filtered = useMemo(() => {
    if (!search.trim()) return currentList;
    const q = search.toLowerCase();
    return currentList.filter((t) =>
      [
        t.disfraces?.sku,
        t.disfraces?.nombre,
        t.alquileres?.numero_contrato,
        t.alquileres?.contratos?.cliente_nombre_snapshot,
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

          {/* Toolbar: rango + chips estado + búsqueda */}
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

            <div className="flex items-center gap-1.5 flex-wrap">
              {(["todos", "pendiente", "en_transito", "recepcionado"] as Vista[]).map((v) => (
                <button
                  key={v}
                  type="button"
                  data-active={tab === v}
                  onClick={() => setTab(v)}
                  className={cn(
                    "h-9 px-3 rounded-full border text-xs font-medium transition-colors",
                    "bg-card text-muted-foreground hover:text-foreground",
                    CHIP_COLOR[v],
                  )}
                >
                  {VISTA_LABEL[v]}
                  <span className="ml-1.5 tabular-nums opacity-70">{counts[v]}</span>
                </button>
              ))}
            </div>

            <div className="relative flex-1 min-w-[200px] max-w-sm ml-auto">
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

          {/* Tabla compacta */}
          {isLoading ? (
            <p className="text-sm text-muted-foreground py-8 text-center">Cargando…</p>
          ) : filtered.length === 0 ? (
            <div className="border rounded-lg p-12 text-center text-muted-foreground">
              <AlertCircle className="h-8 w-8 mx-auto mb-2 opacity-50" />
              <p className="text-sm">
                {search
                  ? "Sin resultados para la búsqueda."
                  : "Sin traslados en este rango de fechas."}
              </p>
            </div>
          ) : (
            <div className="border rounded-lg overflow-hidden">
              <Table>
                <TableHeader>
                  <TableRow className="bg-muted/40 hover:bg-muted/40">
                    <TableHead className="h-9 w-[110px]">SKU</TableHead>
                    <TableHead className="h-9">Disfraz</TableHead>
                    <TableHead className="h-9">Ruta</TableHead>
                    <TableHead className="h-9">Contrato</TableHead>
                    <TableHead className="h-9 w-[130px]">Estado</TableHead>
                    <TableHead className="h-9 w-[110px]">Fecha</TableHead>
                    <TableHead className="h-9 w-[140px] text-right">Acciones</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {filtered.map((t) => {
                    const vista = dbToVista(t.estado);
                    const days = differenceInDays(new Date(t.fecha_limite), new Date());
                    return (
                      <TableRow
                        key={t.id}
                        className={cn("border-l-4 cursor-pointer", urgencyBorder(t.fecha_limite))}
                        onClick={() => setDetalleTarget(t)}
                      >
                        <TableCell className="py-2 font-mono text-xs">
                          {t.disfraces?.sku}
                        </TableCell>
                        <TableCell className="py-2 text-sm font-medium max-w-[220px] truncate">
                          {t.disfraces?.nombre}
                        </TableCell>
                        <TableCell className="py-2 text-xs">
                          <span className="inline-flex items-center gap-1">
                            <span className="font-medium">{t.almacen_origen?.nombre}</span>
                            <ArrowRight className="h-3 w-3 text-muted-foreground" />
                            <span className="font-medium">{t.almacen_destino?.nombre}</span>
                          </span>
                        </TableCell>
                        <TableCell className="py-2 text-xs">
                          {t.alquileres ? (
                            <div className="min-w-0">
                              <span className="font-mono">{t.alquileres.numero_contrato}</span>
                               {t.alquileres.contratos?.cliente_nombre_snapshot && (
                                <span className="text-muted-foreground block truncate max-w-[160px]">
                                   {t.alquileres.contratos.cliente_nombre_snapshot}
                                </span>
                              )}
                            </div>
                          ) : (
                            <span className="text-muted-foreground">—</span>
                          )}
                        </TableCell>
                        <TableCell className="py-2">
                          {vista !== "cancelado" && (
                            <Badge variant="outline" className={cn("text-[10px]", ESTADO_BADGE[vista])}>
                              {VISTA_LABEL[vista]}
                            </Badge>
                          )}
                        </TableCell>
                        <TableCell className="py-2 text-xs">
                          <span className="inline-flex items-center gap-1">
                            <CalendarIcon className="h-3 w-3 text-muted-foreground" />
                            <b
                              className={cn(
                                "tabular-nums",
                                days < 0 ? "text-destructive" : days <= 1 ? "text-warning" : "",
                              )}
                            >
                              {format(new Date(t.fecha_limite), "dd/MM")}
                            </b>
                            {days < 0 && (
                              <span className="text-destructive">({Math.abs(days)}d)</span>
                            )}
                          </span>
                        </TableCell>
                        <TableCell
                          className="py-2 text-right"
                          onClick={(e) => e.stopPropagation()}
                        >
                          <div className="flex items-center justify-end gap-1">
                            {vista === "pendiente" && (
                              <Button
                                size="sm"
                                className="h-7 text-xs"
                                onClick={() => setAction({ kind: "iniciar", traslado: t })}
                              >
                                <Play className="h-3 w-3 mr-1" /> Iniciar
                              </Button>
                            )}
                            {vista === "en_transito" && (
                              <Button
                                size="sm"
                                className="h-7 text-xs"
                                onClick={() => setRecepcionarTarget(t)}
                              >
                                <CheckCircle2 className="h-3 w-3 mr-1" /> Recepcionar
                              </Button>
                            )}
                            <DropdownMenu>
                              <DropdownMenuTrigger asChild>
                                <Button size="sm" variant="outline" className="h-7 w-7 p-0">
                                  <MoreVertical className="h-3.5 w-3.5" />
                                </Button>
                              </DropdownMenuTrigger>
                              <DropdownMenuContent align="end" className="bg-popover z-50">
                                <DropdownMenuItem onClick={() => setDetalleTarget(t)}>
                                  <Eye className="h-3.5 w-3.5 mr-2" /> Ver detalle
                                </DropdownMenuItem>
                                {vista !== "recepcionado" && vista !== "cancelado" && (
                                  <>
                                    <DropdownMenuSeparator />
                                    <DropdownMenuItem
                                      className="text-destructive focus:text-destructive"
                                      onClick={() => cancelar.mutate({ id: t.id })}
                                    >
                                      <X className="h-3.5 w-3.5 mr-2" /> Cancelar traslado
                                    </DropdownMenuItem>
                                  </>
                                )}
                              </DropdownMenuContent>
                            </DropdownMenu>
                          </div>
                        </TableCell>
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>
            </div>
          )}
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
