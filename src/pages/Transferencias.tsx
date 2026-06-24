import { useMemo, useState } from "react";
import AppLayout from "@/components/layout/AppLayout";
import { Card, CardContent } from "@/components/ui/card";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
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
  TRANSFERENCIA_ESTADO_LABELS,
  type Transferencia,
  type TransferenciaEstado,
} from "@/hooks/useTransferencias";
import TransferenciaWizard from "@/components/transferencias/TransferenciaWizard";
import RecepcionarLoteDialog from "@/components/transferencias/RecepcionarLoteDialog";
import TransferenciaDetailDialog from "@/components/transferencias/TransferenciaDetailDialog";
import MarcarPreparadoDialog from "@/components/transferencias/MarcarPreparadoDialog";
import { format, differenceInDays } from "date-fns";
import { cn } from "@/lib/utils";

type Vista = "pendiente" | "en_transito" | "recepcionado";

const VISTA_DB: Record<Vista, TransferenciaEstado[]> = {
  pendiente: ["pendiente", "preparado"],
  en_transito: ["en_transito", "en_destino"],
  recepcionado: ["recepcionado"],
};

const VISTA_LABEL: Record<Vista, string> = {
  pendiente: "Pendientes",
  en_transito: "En tránsito",
  recepcionado: "Recepcionados",
};

const KPI_COLOR: Record<Vista, string> = {
  pendiente: "border-warning/30 hover:border-warning/60 data-[active=true]:bg-warning/10 data-[active=true]:border-warning",
  en_transito: "border-info/30 hover:border-info/60 data-[active=true]:bg-info/10 data-[active=true]:border-info",
  recepcionado: "border-success/30 hover:border-success/60 data-[active=true]:bg-success/10 data-[active=true]:border-success",
};

function dbToVista(e: TransferenciaEstado): Vista | "cancelado" {
  if (e === "cancelado") return "cancelado";
  if (e === "recepcionado") return "recepcionado";
  if (e === "en_transito" || e === "en_destino") return "en_transito";
  return "pendiente";
}

function urgencyBorder(fechaLimite: string) {
  const d = differenceInDays(new Date(fechaLimite), new Date());
  if (d < 0) return "border-l-destructive";
  if (d <= 1) return "border-l-warning";
  return "border-l-primary";
}

function Stepper({ vista }: { vista: Vista }) {
  const orden: Vista[] = ["pendiente", "en_transito", "recepcionado"];
  const idx = orden.indexOf(vista);
  return (
    <div className="flex items-center gap-0.5 flex-1 min-w-[60px]">
      {orden.map((e, i) => (
        <div
          key={e}
          className={`h-1 flex-1 rounded-full ${i <= idx ? "bg-primary" : "bg-muted"}`}
        />
      ))}
    </div>
  );
}

export default function Transferencias() {
  const { data: lista = [], isLoading } = useTransferencias("todos");
  const [tab, setTab] = useState<Vista>("pendiente");
  const [search, setSearch] = useState("");
  const [wizardOpen, setWizardOpen] = useState(false);
  const [recepTarget, setRecepTarget] = useState<Transferencia | null>(null);
  const [detalleTarget, setDetalleTarget] = useState<Transferencia | null>(null);
  const [prepTarget, setPrepTarget] = useState<Transferencia | null>(null);

  const prepM = useMarcarPreparadoTrans();
  const iniM = useIniciarTransferencia();
  const llegM = useConfirmarLlegadaTrans();
  const cancelM = useCancelarTransferencia();

  const grouped = useMemo(() => {
    const g: Record<Vista, Transferencia[]> = { pendiente: [], en_transito: [], recepcionado: [] };
    for (const t of lista) {
      if (VISTA_DB.pendiente.includes(t.estado)) g.pendiente.push(t);
      else if (VISTA_DB.en_transito.includes(t.estado)) g.en_transito.push(t);
      else if (t.estado === "recepcionado") g.recepcionado.push(t);
    }
    return g;
  }, [lista]);

  const counts = {
    pendiente: grouped.pendiente.length,
    en_transito: grouped.en_transito.length,
    recepcionado: grouped.recepcionado.length,
  };

  const current = grouped[tab];
  const filtered = useMemo(() => {
    if (!search.trim()) return current;
    const q = search.toLowerCase();
    return current.filter((t) =>
      [t.codigo, t.motivo, t.almacen_origen?.nombre, t.almacen_destino?.nombre]
        .filter(Boolean)
        .some((s) => String(s).toLowerCase().includes(q))
    );
  }, [current, search]);

  return (
    <AppLayout>
      <div className="p-6 space-y-4">
        {/* Header */}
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

        {/* Filtros */}
        <div className="relative max-w-md">
          <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-muted-foreground" />
          <Input
            placeholder="Buscar código, motivo, almacén…"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="pl-8 h-9"
          />
        </div>

        {/* KPI */}
        <div className="grid grid-cols-3 gap-2">
          {(["pendiente", "en_transito", "recepcionado"] as Vista[]).map((v) => (
            <button
              key={v}
              data-active={tab === v}
              onClick={() => setTab(v)}
              className={cn("rounded-lg border-2 bg-card p-3 text-left transition-all", KPI_COLOR[v])}
            >
              <p className="text-[11px] uppercase tracking-wide text-muted-foreground">
                {VISTA_LABEL[v]}
              </p>
              <p className="text-2xl font-bold tabular-nums">{counts[v]}</p>
            </button>
          ))}
        </div>

        <Tabs value={tab} onValueChange={(v) => setTab(v as Vista)}>
          <TabsList>
            <TabsTrigger value="pendiente">Pendientes ({counts.pendiente})</TabsTrigger>
            <TabsTrigger value="en_transito">En tránsito ({counts.en_transito})</TabsTrigger>
            <TabsTrigger value="recepcionado">Recepcionados ({counts.recepcionado})</TabsTrigger>
          </TabsList>
        </Tabs>

        {/* Lista */}
        {isLoading ? (
          <p className="text-sm text-muted-foreground py-8 text-center">Cargando…</p>
        ) : filtered.length === 0 ? (
          <div className="border rounded-lg p-12 text-center text-muted-foreground">
            <PackageCheck className="h-12 w-12 mx-auto opacity-30 mb-2" />
            <p className="text-sm">Sin transferencias en esta vista.</p>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
            {filtered.map((t) => {
              const vista = dbToVista(t.estado);
              const days = differenceInDays(new Date(t.fecha_limite), new Date());
              return (
                <Card key={t.id} className={`border-l-4 ${urgencyBorder(t.fecha_limite)}`}>
                  <CardContent className="p-3 space-y-1.5">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="font-mono text-xs text-muted-foreground">{t.codigo}</p>
                        <p className="text-sm font-medium">
                          {t.total_items} disfraz{t.total_items === 1 ? "" : "es"}
                        </p>
                      </div>
                      <Badge variant="outline" className="text-[10px] shrink-0">
                        {TRANSFERENCIA_ESTADO_LABELS[t.estado]}
                      </Badge>
                    </div>

                    <div className="text-xs text-muted-foreground flex items-center gap-1 truncate">
                      <span className="font-medium text-foreground">{t.almacen_origen?.nombre}</span>
                      <ArrowRight className="h-3 w-3 shrink-0" />
                      <span className="font-medium text-foreground">{t.almacen_destino?.nombre}</span>
                    </div>

                    {t.motivo && (
                      <p className="text-[11px] text-muted-foreground italic truncate">
                        {t.motivo}
                      </p>
                    )}

                    {vista !== "cancelado" && (
                      <div className="flex items-center gap-2 pt-0.5">
                        <Stepper vista={vista as Vista} />
                        <div className="text-[11px] text-muted-foreground flex items-center gap-1 shrink-0">
                          <CalendarIcon className="h-3 w-3" />
                          <b className={days < 0 ? "text-destructive" : days <= 1 ? "text-warning" : ""}>
                            {format(new Date(t.fecha_limite), "dd/MM")}
                          </b>
                          {days < 0 && <span className="text-destructive">({Math.abs(days)}d)</span>}
                          {days >= 0 && days <= 2 && <span>(en {days}d)</span>}
                        </div>
                      </div>
                    )}

                    <div className="flex gap-1.5 pt-1.5">
                      {t.estado === "pendiente" && (
                        <Button size="sm" className="flex-1 h-7 text-xs" onClick={() => setPrepTarget(t)}>
                          <CheckCircle2 className="h-3 w-3 mr-1" /> Marcar preparado
                        </Button>
                      )}
                      {t.estado === "preparado" && (
                        <Button size="sm" className="flex-1 h-7 text-xs" onClick={() => iniM.mutate({ id: t.id })}>
                          <Play className="h-3 w-3 mr-1" /> Iniciar tránsito
                        </Button>
                      )}
                      {t.estado === "en_transito" && (
                        <Button size="sm" className="flex-1 h-7 text-xs" onClick={() => llegM.mutate({ id: t.id })}>
                          <CheckCircle2 className="h-3 w-3 mr-1" /> Confirmar llegada
                        </Button>
                      )}
                      {t.estado === "en_destino" && (
                        <Button size="sm" className="flex-1 h-7 text-xs" onClick={() => setRecepTarget(t)}>
                          <CheckCircle2 className="h-3 w-3 mr-1" /> Recepcionar
                        </Button>
                      )}
                      {(t.estado === "recepcionado" || t.estado === "cancelado") && (
                        <Button size="sm" variant="outline" className="flex-1 h-7 text-xs" onClick={() => setDetalleTarget(t)}>
                          <Eye className="h-3 w-3 mr-1" /> Ver detalle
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
                          {t.estado !== "recepcionado" && t.estado !== "cancelado" && (
                            <>
                              <DropdownMenuSeparator />
                              <DropdownMenuItem
                                className="text-destructive focus:text-destructive"
                                onClick={() => cancelM.mutate({ id: t.id })}
                              >
                                <X className="h-3.5 w-3.5 mr-2" /> Cancelar
                              </DropdownMenuItem>
                            </>
                          )}
                        </DropdownMenuContent>
                      </DropdownMenu>
                    </div>
                  </CardContent>
                </Card>
              );
            })}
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
