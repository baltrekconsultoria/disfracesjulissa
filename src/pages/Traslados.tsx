import { useState } from "react";
import AppLayout from "@/components/layout/AppLayout";
import { Card, CardContent } from "@/components/ui/card";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  Truck, ArrowRight, Calendar, User, AlertCircle, Play, CheckCircle2, X,
  Eye, Package, MapPin,
} from "lucide-react";
import {
  useTraslados,
  useMarcarPreparado,
  useIniciarTraslado,
  useConfirmarLlegada,
  useCancelarTraslado,
  TRASLADO_ESTADO_LABELS,
  TRASLADO_ESTADO_ORDEN,
  type Traslado,
  type TrasladoEstado,
} from "@/hooks/useTraslados";
import CompletarTrasladoDialog from "@/components/traslados/CompletarTrasladoDialog";
import TrasladoDetailDialog from "@/components/traslados/TrasladoDetailDialog";
import ComentarioPromptDialog from "@/components/traslados/ComentarioPromptDialog";
import { format, differenceInDays } from "date-fns";

const ESTADO_COLOR: Record<TrasladoEstado, string> = {
  pendiente: "bg-warning/10 text-warning border-warning/20",
  preparado: "bg-accent/10 text-accent-foreground border-accent/30",
  en_transito: "bg-info/10 text-info border-info/20",
  en_destino: "bg-primary/10 text-primary border-primary/20",
  recepcionado: "bg-success/10 text-success border-success/20",
  cancelado: "bg-muted text-muted-foreground",
};

function urgencyColor(fechaLimite: string) {
  const days = differenceInDays(new Date(fechaLimite), new Date());
  if (days < 0) return "border-l-destructive";
  if (days <= 1) return "border-l-warning";
  return "border-l-primary";
}

function Stepper({ estado }: { estado: TrasladoEstado }) {
  if (estado === "cancelado") return null;
  const currentIdx = TRASLADO_ESTADO_ORDEN.indexOf(estado);
  return (
    <div className="flex items-center gap-1 text-[10px]">
      {TRASLADO_ESTADO_ORDEN.map((e, i) => {
        const done = i <= currentIdx;
        return (
          <div key={e} className="flex items-center gap-1 flex-1">
            <div
              className={`h-1.5 flex-1 rounded-full ${done ? "bg-primary" : "bg-muted"}`}
              title={TRASLADO_ESTADO_LABELS[e]}
            />
          </div>
        );
      })}
    </div>
  );
}

type ActionDialog = { kind: "preparar" | "iniciar" | "confirmar_llegada"; traslado: Traslado } | null;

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
  const days = differenceInDays(new Date(t.fecha_limite), new Date());

  return (
    <Card className={`border-l-4 ${urgencyColor(t.fecha_limite)}`}>
      <CardContent className="p-4 space-y-2">
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <p className="text-sm font-medium truncate">{t.disfraces?.nombre}</p>
            <p className="text-xs font-mono text-muted-foreground">{t.disfraces?.sku}</p>
          </div>
          <Badge variant="outline" className={ESTADO_COLOR[t.estado]}>
            {TRASLADO_ESTADO_LABELS[t.estado]}
          </Badge>
        </div>

        <Stepper estado={t.estado} />

        <div className="flex items-center gap-1 text-xs">
          <span className="font-medium">{t.almacen_origen?.nombre}</span>
          <ArrowRight className="h-3 w-3 text-muted-foreground" />
          <span className="font-medium">{t.almacen_destino?.nombre}</span>
        </div>

        {t.alquileres && (
          <p className="text-xs text-muted-foreground">
            Contrato <span className="font-mono">{t.alquileres.numero_contrato}</span>
            {t.alquileres.clientes?.nombre && ` · ${t.alquileres.clientes.nombre}`}
          </p>
        )}

        <div className="flex items-center gap-2 text-xs text-muted-foreground">
          <Calendar className="h-3 w-3" />
          Límite: <b className={days < 0 ? "text-destructive" : days <= 1 ? "text-warning" : ""}>
            {format(new Date(t.fecha_limite), "dd/MM/yyyy")}
          </b>
          {days < 0 && <span className="text-destructive">(vencido {Math.abs(days)}d)</span>}
          {days >= 0 && days <= 2 && <span>(en {days}d)</span>}
        </div>

        <div className="text-[11px] text-muted-foreground space-y-0.5 pt-1 border-t">
          <p><User className="inline h-3 w-3 mr-1" /> Solicitó: {t.solicitante_profile?.nombre_completo ?? "—"}</p>
          {t.preparador_profile && <p><User className="inline h-3 w-3 mr-1" /> Preparó: {t.preparador_profile.nombre_completo}</p>}
          {t.trasladador_profile && <p><User className="inline h-3 w-3 mr-1" /> Transportó: {t.trasladador_profile.nombre_completo}</p>}
          {t.receptor_destino_profile && <p><User className="inline h-3 w-3 mr-1" /> Recibió en destino: {t.receptor_destino_profile.nombre_completo}</p>}
          {t.recepcionador_profile && <p><User className="inline h-3 w-3 mr-1" /> Recepcionó: {t.recepcionador_profile.nombre_completo}</p>}
        </div>

        <div className="flex gap-1.5 pt-2 flex-wrap">
          <Button size="sm" variant="outline" className="flex-1 min-w-[110px]" onClick={() => onVerDetalle(t)}>
            <Eye className="h-3 w-3 mr-1" /> Ver disfraz
          </Button>

          {t.estado === "pendiente" && (
            <Button size="sm" variant="outline" onClick={() => onAction({ kind: "preparar", traslado: t })}>
              <Package className="h-3 w-3 mr-1" /> Preparar
            </Button>
          )}
          {(t.estado === "pendiente" || t.estado === "preparado") && (
            <Button size="sm" variant="outline" onClick={() => onAction({ kind: "iniciar", traslado: t })}>
              <Play className="h-3 w-3 mr-1" /> Iniciar
            </Button>
          )}
          {t.estado === "en_transito" && (
            <Button size="sm" variant="outline" onClick={() => onAction({ kind: "confirmar_llegada", traslado: t })}>
              <MapPin className="h-3 w-3 mr-1" /> Llegó
            </Button>
          )}
          {(t.estado === "en_transito" || t.estado === "en_destino") && (
            <Button size="sm" onClick={() => onRecepcionar(t)}>
              <CheckCircle2 className="h-3 w-3 mr-1" /> Recepcionar
            </Button>
          )}
          {t.estado !== "recepcionado" && t.estado !== "cancelado" && (
            <Button size="sm" variant="ghost" onClick={() => cancelar.mutate({ id: t.id })}>
              <X className="h-3 w-3" />
            </Button>
          )}
        </div>
      </CardContent>
    </Card>
  );
}

export default function Traslados() {
  const [tab, setTab] = useState<TrasladoEstado>("pendiente");
  const { data: traslados = [], isLoading } = useTraslados(tab);
  const [recepcionarTarget, setRecepcionarTarget] = useState<Traslado | null>(null);
  const [detalleTarget, setDetalleTarget] = useState<Traslado | null>(null);
  const [action, setAction] = useState<ActionDialog>(null);

  const prepararM = useMarcarPreparado();
  const iniciarM = useIniciarTraslado();
  const llegadaM = useConfirmarLlegada();

  const actionMeta = action && {
    preparar: {
      title: "Marcar como preparado",
      description: "Confirma que el disfraz y sus piezas están empacados en origen.",
      confirmLabel: "Marcar preparado",
      mutation: prepararM,
    },
    iniciar: {
      title: "Iniciar transporte",
      description: "Confirma que el disfraz salió físicamente del almacén origen.",
      confirmLabel: "Iniciar traslado",
      mutation: iniciarM,
    },
    confirmar_llegada: {
      title: "Confirmar llegada al destino",
      description: "El disfraz llegó al almacén destino y queda en la ubicación EN TRÁNSITO hasta ser ubicado definitivamente.",
      confirmLabel: "Confirmar llegada",
      mutation: llegadaM,
    },
  }[action.kind];

  return (
    <AppLayout>
      <div className="p-6 space-y-6">
        <div>
          <h1 className="text-2xl font-display font-bold flex items-center gap-2">
            <Truck className="h-6 w-6 text-primary" /> Traslados internos
          </h1>
          <p className="text-sm text-muted-foreground">
            Trazabilidad completa: preparado → en tránsito → en destino → recepcionado. Cada paso registra usuario, fecha y comentario.
          </p>
        </div>

        <Tabs value={tab} onValueChange={(v) => setTab(v as TrasladoEstado)}>
          <TabsList className="flex-wrap h-auto">
            <TabsTrigger value="pendiente">Pendientes</TabsTrigger>
            <TabsTrigger value="preparado">Preparados</TabsTrigger>
            <TabsTrigger value="en_transito">En tránsito</TabsTrigger>
            <TabsTrigger value="en_destino">En destino</TabsTrigger>
            <TabsTrigger value="recepcionado">Recepcionados</TabsTrigger>
            <TabsTrigger value="cancelado">Cancelados</TabsTrigger>
          </TabsList>

          <TabsContent value={tab} className="mt-4">
            {isLoading ? (
              <p className="text-sm text-muted-foreground py-8 text-center">Cargando…</p>
            ) : traslados.length === 0 ? (
              <Card>
                <CardContent className="py-12 text-center text-muted-foreground">
                  <AlertCircle className="h-8 w-8 mx-auto mb-2 opacity-50" />
                  <p>Sin traslados en esta categoría.</p>
                </CardContent>
              </Card>
            ) : (
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {traslados.map((t) => (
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

      {action && actionMeta && (
        <ComentarioPromptDialog
          open={!!action}
          onClose={() => setAction(null)}
          title={actionMeta.title}
          description={actionMeta.description}
          confirmLabel={actionMeta.confirmLabel}
          pending={actionMeta.mutation.isPending}
          onConfirm={async (comentario) => {
            await actionMeta.mutation.mutateAsync({ id: action.traslado.id, comentario });
          }}
        />
      )}
    </AppLayout>
  );
}
