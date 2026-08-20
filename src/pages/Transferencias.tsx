import { useMemo, useState } from "react";
import AppLayout from "@/components/layout/AppLayout";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
  DropdownMenuSeparator,
} from "@/components/ui/dropdown-menu";
import {
  PackageCheck,
  Plus,
  ArrowRight,
  Play,
  CheckCircle2,
  Eye,
  MoreVertical,
  Search,
  CalendarIcon,
  X,
} from "lucide-react";
import {
  useTransferencias,
  useMarcarPreparadoTrans,
  useIniciarTransferencia,
  useConfirmarLlegadaTrans,
  useCancelarTransferencia,
  useTransferenciasKpis,
  type Transferencia,
  type TransferenciaEstado,
} from "@/hooks/useTransferencias";
import TransferenciaWizard from "@/components/transferencias/TransferenciaWizard";
import RecepcionarLoteDialog from "@/components/transferencias/RecepcionarLoteDialog";
import TransferenciaDetailDialog from "@/components/transferencias/TransferenciaDetailDialog";
import MarcarPreparadoDialog from "@/components/transferencias/MarcarPreparadoDialog";
import { format, differenceInDays } from "date-fns";
import { cn } from "@/lib/utils";
import { puedeCancelar } from "@/lib/transferencias";


type Vista = "todos" | "pendiente" | "en_transito" | "recepcionado";

const VISTA_LABEL: Record<Vista, string> = {
  todos: "Todos",
  pendiente: "Pendientes",
  en_transito: "En tránsito",
  recepcionado: "Recepcionados",
};

const VISTA_DB: Record<Exclude<Vista, "todos">, TransferenciaEstado[]> = {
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

function dbToVista(e: TransferenciaEstado): Exclude<Vista, "todos"> | "cancelado" {
  if (e === "cancelado") return "cancelado";
  if (e === "recepcionado") return "recepcionado";
  if (e === "en_transito" || e === "en_destino") return "en_transito";
  return "pendiente";
}

function urgencyBorder(fechaLimite: string) {
  const d = differenceInDays(new Date(fechaLimite), new Date());
  if (d < 0) return "border-l-destructive";
  if (d <= 1) return "border-l-warning";
  return "border-l-primary/40";
}

export default function Transferencias() {
  const { data: lista = [], isLoading } = useTransferencias("todos");
  const [tab, setTab] = useState<Vista>("todos");
  const [search, setSearch] = useState("");
  const [wizardOpen, setWizardOpen] = useState(false);
  const [recepTarget, setRecepTarget] = useState<Transferencia | null>(null);
  const [detalleTarget, setDetalleTarget] = useState<Transferencia | null>(null);
  const [prepTarget, setPrepTarget] = useState<Transferencia | null>(null);

  const iniM = useIniciarTransferencia();
  const llegM = useConfirmarLlegadaTrans();
  const cancelM = useCancelarTransferencia();
  const { data: kpis } = useTransferenciasKpis();
  useMarcarPreparadoTrans();

  const counts = useMemo(() => {
    const c = { todos: 0, pendiente: 0, en_transito: 0, recepcionado: 0 };
    for (const t of lista) {
      if (t.estado === "cancelado") continue;
      c.todos++;
      const v = dbToVista(t.estado);
      if (v !== "cancelado") c[v]++;
    }
    return c;
  }, [lista]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return lista.filter((t) => {
      if (t.estado === "cancelado") return false;
      if (tab !== "todos" && !VISTA_DB[tab].includes(t.estado)) return false;
      if (!q) return true;
      return [t.codigo, t.motivo, t.almacen_origen?.nombre, t.almacen_destino?.nombre]
        .filter(Boolean)
        .some((s) => String(s).toLowerCase().includes(q));
    });
  }, [lista, tab, search]);

  return (
    <AppLayout>
      <div className="p-6 space-y-4">
        <div className="flex items-center justify-between flex-wrap gap-3">
          <div className="flex items-center gap-2">
            <PackageCheck className="h-6 w-6 text-primary" />
            <h1 className="text-2xl font-display font-bold">Transferencias entre almacenes</h1>
          </div>
          <Button onClick={() => setWizardOpen(true)}>
            <Plus className="h-4 w-4 mr-1.5" />
            Nueva transferencia
          </Button>
        </div>

        {/* R-T12 — Dashboard ligero (4 KPIs) */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          {[
            { label: "Pendientes de preparar", value: kpis?.porPreparar ?? 0, cls: "text-warning" },
            { label: "En tránsito", value: kpis?.enTransito ?? 0, cls: "text-info" },
            { label: "Con discrepancia", value: kpis?.conDiscrepancia ?? 0, cls: "text-destructive" },
            { label: "Recibidas hoy", value: kpis?.recibidasHoy ?? 0, cls: "text-success" },
          ].map((k) => (
            <div key={k.label} className="border rounded-lg p-3 bg-card">
              <p className="text-xs text-muted-foreground">{k.label}</p>
              <p className={cn("text-2xl font-bold tabular-nums", k.cls)}>{k.value}</p>
            </div>
          ))}
        </div>

        {/* Toolbar: chips de estado + búsqueda */}

        <div className="flex flex-wrap items-center gap-2">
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
          <div className="relative flex-1 min-w-[220px] max-w-sm ml-auto">
            <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-muted-foreground" />
            <Input
              placeholder="Buscar código, motivo, almacén…"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="pl-8 h-9"
            />
          </div>
        </div>

        {/* Tabla compacta */}
        {isLoading ? (
          <p className="text-sm text-muted-foreground py-8 text-center">Cargando…</p>
        ) : filtered.length === 0 ? (
          <div className="border rounded-lg p-12 text-center text-muted-foreground">
            <PackageCheck className="h-12 w-12 mx-auto opacity-30 mb-2" />
            <p className="text-sm">Sin transferencias en esta vista.</p>
          </div>
        ) : (
          <div className="border rounded-lg overflow-hidden">
            <Table>
              <TableHeader>
                <TableRow className="bg-muted/40 hover:bg-muted/40">
                  <TableHead className="h-9 w-[110px]">Código</TableHead>
                  <TableHead className="h-9">Items</TableHead>
                  <TableHead className="h-9">Ruta</TableHead>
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
                      <TableCell className="py-2 font-mono text-xs">{t.codigo}</TableCell>
                      <TableCell className="py-2 text-sm">
                        <span className="font-medium">{t.total_items}</span>{" "}
                        <span className="text-muted-foreground">
                          disfraz{t.total_items === 1 ? "" : "es"}
                        </span>
                        {t.motivo && (
                          <span className="text-muted-foreground italic ml-2 text-xs">· {t.motivo}</span>
                        )}
                      </TableCell>
                      <TableCell className="py-2 text-xs">
                        <span className="inline-flex items-center gap-1">
                          <span className="font-medium">{t.almacen_origen?.nombre}</span>
                          <ArrowRight className="h-3 w-3 text-muted-foreground" />
                          <span className="font-medium">{t.almacen_destino?.nombre}</span>
                        </span>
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
                          {t.estado === "pendiente" && (
                            <Button size="sm" className="h-7 text-xs" onClick={() => setPrepTarget(t)}>
                              <CheckCircle2 className="h-3 w-3 mr-1" /> Preparar
                            </Button>
                          )}
                          {t.estado === "preparado" && (
                            <Button size="sm" className="h-7 text-xs" onClick={() => iniM.mutate({ id: t.id })}>
                              <Play className="h-3 w-3 mr-1" /> Iniciar
                            </Button>
                          )}
                          {t.estado === "en_transito" && (
                            <Button size="sm" className="h-7 text-xs" onClick={() => llegM.mutate({ id: t.id })}>
                              <CheckCircle2 className="h-3 w-3 mr-1" /> Llegada
                            </Button>
                          )}
                          {t.estado === "en_destino" && (
                            <Button size="sm" className="h-7 text-xs" onClick={() => setRecepTarget(t)}>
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
                              {/* R-T08: cancelar solo ANTES del despacho */}
                              {puedeCancelar(t.estado) && (
                                <>
                                  <DropdownMenuSeparator />
                                  <DropdownMenuItem
                                    className="text-destructive focus:text-destructive"
                                    onClick={() => {
                                      if (
                                        !window.confirm(
                                          `¿Cancelar ${t.codigo}? Las ${t.total_items} unidad(es) quedarán libres para otras operaciones.`
                                        )
                                      )
                                        return;

                                      const motivo = window.prompt(
                                        "Motivo de la cancelación (obligatorio):",
                                        ""
                                      );
                                      if (!motivo?.trim()) return;
                                      cancelM.mutate({ id: t.id, motivo: motivo.trim().toUpperCase() });
                                    }}
                                  >
                                    <X className="h-3.5 w-3.5 mr-2" /> Cancelar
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

      <TransferenciaWizard open={wizardOpen} onClose={() => setWizardOpen(false)} />
      <RecepcionarLoteDialog
        open={!!recepTarget}
        onClose={() => setRecepTarget(null)}
        transferencia={recepTarget}
      />
      <TransferenciaDetailDialog
        open={!!detalleTarget}
        onClose={() => setDetalleTarget(null)}
        transferencia={detalleTarget}
      />
      <MarcarPreparadoDialog
        open={!!prepTarget}
        onClose={() => setPrepTarget(null)}
        transferencia={prepTarget}
      />
    </AppLayout>
  );
}
