import { useState } from "react";
import AppLayout from "@/components/layout/AppLayout";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Truck, ArrowRight, Calendar, User, AlertCircle, Play, CheckCircle2, X } from "lucide-react";
import { useTraslados, useIniciarTraslado, useCancelarTraslado, type Traslado, type TrasladoEstado } from "@/hooks/useTraslados";
import CompletarTrasladoDialog from "@/components/traslados/CompletarTrasladoDialog";
import { format, differenceInDays } from "date-fns";

const ESTADO_COLOR: Record<TrasladoEstado, string> = {
  pendiente: "bg-warning/10 text-warning border-warning/20",
  en_transito: "bg-info/10 text-info border-info/20",
  recepcionado: "bg-success/10 text-success border-success/20",
  cancelado: "bg-muted text-muted-foreground",
};

function urgencyColor(fechaLimite: string) {
  const days = differenceInDays(new Date(fechaLimite), new Date());
  if (days < 0) return "border-l-destructive";
  if (days <= 1) return "border-l-warning";
  return "border-l-primary";
}

function TrasladoCard({ t, onRecepcionar }: { t: Traslado; onRecepcionar: (t: Traslado) => void }) {
  const iniciar = useIniciarTraslado();
  const cancelar = useCancelarTraslado();
  const days = differenceInDays(new Date(t.fecha_limite), new Date());

  return (
    <Card className={`border-l-4 ${urgencyColor(t.fecha_limite)}`}>
      <CardContent className="p-4 space-y-2">
        <div className="flex items-start justify-between gap-2">
          <div>
            <p className="text-sm font-medium">{t.disfraces?.nombre}</p>
            <p className="text-xs font-mono text-muted-foreground">{t.disfraces?.sku}</p>
          </div>
          <Badge variant="outline" className={ESTADO_COLOR[t.estado]}>{t.estado}</Badge>
        </div>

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
          {t.trasladador_profile && <p><User className="inline h-3 w-3 mr-1" /> Trasladó: {t.trasladador_profile.nombre_completo}</p>}
          {t.recepcionador_profile && <p><User className="inline h-3 w-3 mr-1" /> Recibió: {t.recepcionador_profile.nombre_completo}</p>}
        </div>

        {t.estado !== "recepcionado" && t.estado !== "cancelado" && (
          <div className="flex gap-2 pt-2">
            {t.estado === "pendiente" && (
              <Button size="sm" variant="outline" className="flex-1" onClick={() => iniciar.mutate(t.id)} disabled={iniciar.isPending}>
                <Play className="h-3 w-3 mr-1" /> Iniciar
              </Button>
            )}
            {t.estado === "en_transito" && (
              <Button size="sm" className="flex-1" onClick={() => onRecepcionar(t)}>
                <CheckCircle2 className="h-3 w-3 mr-1" /> Recepcionar
              </Button>
            )}
            <Button size="sm" variant="ghost" onClick={() => cancelar.mutate({ id: t.id })}>
              <X className="h-3 w-3" />
            </Button>
          </div>
        )}
      </CardContent>
    </Card>
  );
}

export default function Traslados() {
  const [tab, setTab] = useState<TrasladoEstado>("pendiente");
  const { data: traslados = [], isLoading } = useTraslados(tab);
  const [selected, setSelected] = useState<Traslado | null>(null);

  return (
    <AppLayout>
      <div className="p-6 space-y-6">
        <div>
          <h1 className="text-2xl font-display font-bold flex items-center gap-2">
            <Truck className="h-6 w-6 text-primary" /> Traslados internos
          </h1>
          <p className="text-sm text-muted-foreground">
            Movimientos de disfraces entre almacenes con trazabilidad de quién solicita, traslada y recepciona.
          </p>
        </div>

        <Tabs value={tab} onValueChange={(v) => setTab(v as TrasladoEstado)}>
          <TabsList>
            <TabsTrigger value="pendiente">Pendientes</TabsTrigger>
            <TabsTrigger value="en_transito">En tránsito</TabsTrigger>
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
                {traslados.map((t) => <TrasladoCard key={t.id} t={t} onRecepcionar={setSelected} />)}
              </div>
            )}
          </TabsContent>
        </Tabs>
      </div>

      <CompletarTrasladoDialog
        open={!!selected}
        onClose={() => setSelected(null)}
        traslado={selected}
      />
    </AppLayout>
  );
}
