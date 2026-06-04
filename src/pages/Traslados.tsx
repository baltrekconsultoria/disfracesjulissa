import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import AppLayout from "@/components/layout/AppLayout";
import { Card, CardContent } from "@/components/ui/card";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  Truck, ArrowRight, Calendar, User, AlertCircle, Play, CheckCircle2, X, Eye,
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
import { format, differenceInDays } from "date-fns";

/**
 * Vista simplificada: solo 3 estados visibles para el usuario.
 *   pendiente    → incluye los registros DB en {pendiente, preparado}
 *   en_transito  → incluye los registros DB en {en_transito, en_destino}
 *   recepcionado → exacto
 *
 * Las transiciones intermedias se ejecutan en cadena de forma transparente.
 */
type VistaEstado = "pendiente" | "en_transito" | "recepcionado";

const VISTA_LABEL: Record<VistaEstado, string> = {
  pendiente: "Pendiente",
  en_transito: "En tránsito",
  recepcionado: "Recepcionado",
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
    <div className="flex items-center gap-1 text-[10px]">
      {orden.map((e, i) => {
        const done = i <= idx;
        return (
          <div key={e} className="flex items-center gap-1 flex-1">
            <div
              className={`h-1.5 flex-1 rounded-full ${done ? "bg-primary" : "bg-muted"}`}
              title={VISTA_LABEL[e]}
            />
          </div>
        );
      })}
    </div>
  );
}

/** Query directo que agrupa los estados DB bajo la vista solicitada. */
function useTrasladosVista(vista: VistaEstado) {
  return useQuery({
    queryKey: ["traslados", "vista", vista],
    queryFn: async () => {
      const dbStates = VISTA_DB_STATES[vista];
      const { data, error } = await supabase
        .from("traslados")
        .select(
          "*, disfraces(sku, nombre, imagen_url), almacen_origen:almacen_origen_id(nombre), almacen_destino:almacen_destino_id(nombre), ubicacion_destino_final:ubicacion_destino_final_id(nombre, path), alquileres!traslados_alquiler_id_fkey(numero_contrato, fecha_recoge, clientes(nombre))"
        )
        .in("estado", dbStates)
        .order("fecha_limite", { ascending: true });
      if (error) throw error;
      const rows = (data ?? []) as any[];
      // Resolver nombres de usuarios involucrados
      const ids = [
        ...new Set(
          rows
            .flatMap((r) => [r.solicitado_por, r.preparado_por, r.trasladado_por, r.recibido_en_destino_por, r.recepcionado_por])
            .filter(Boolean) as string[]
        ),
      ];
      let map: Record<string, string> = {};
      if (ids.length > 0) {
        const { data: profs } = await supabase.from("profiles").select("id, nombre_completo").in("id", ids);
        map = Object.fromEntries((profs ?? []).map((p: any) => [p.id, p.nombre_completo]));
      }
      return rows.map((r) => ({
        ...r,
        solicitante_profile: r.solicitado_por ? { nombre_completo: map[r.solicitado_por] ?? "—" } : null,
        preparador_profile: r.preparado_por ? { nombre_completo: map[r.preparado_por] ?? "—" } : null,
        trasladador_profile: r.trasladado_por ? { nombre_completo: map[r.trasladado_por] ?? "—" } : null,
        receptor_destino_profile: r.recibido_en_destino_por ? { nombre_completo: map[r.recibido_en_destino_por] ?? "—" } : null,
        recepcionador_profile: r.recepcionado_por ? { nombre_completo: map[r.recepcionado_por] ?? "—" } : null,
      })) as Traslado[];
    },
  });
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
      <CardContent className="p-4 space-y-2">
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <p className="text-sm font-medium truncate">{t.disfraces?.nombre}</p>
            <p className="text-xs font-mono text-muted-foreground">{t.disfraces?.sku}</p>
          </div>
          {vista !== "cancelado" && (
            <Badge variant="outline" className={ESTADO_COLOR[vista]}>
              {VISTA_LABEL[vista]}
            </Badge>
          )}
        </div>

        {vista !== "cancelado" && <Stepper vista={vista} />}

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
          {t.trasladador_profile && <p><User className="inline h-3 w-3 mr-1" /> Transportó: {t.trasladador_profile.nombre_completo}</p>}
          {t.recepcionador_profile && <p><User className="inline h-3 w-3 mr-1" /> Recepcionó: {t.recepcionador_profile.nombre_completo}</p>}
        </div>

        <div className="flex gap-1.5 pt-2 flex-wrap">
          <Button size="sm" variant="outline" className="flex-1 min-w-[110px]" onClick={() => onVerDetalle(t)}>
            <Eye className="h-3 w-3 mr-1" /> Ver disfraz
          </Button>

          {vista === "pendiente" && (
            <Button size="sm" variant="outline" onClick={() => onAction({ kind: "iniciar", traslado: t })}>
              <Play className="h-3 w-3 mr-1" /> Iniciar traslado
            </Button>
          )}
          {vista === "en_transito" && (
            <Button size="sm" onClick={() => onRecepcionar(t)}>
              <CheckCircle2 className="h-3 w-3 mr-1" /> Recepcionar
            </Button>
          )}
          {vista !== "recepcionado" && vista !== "cancelado" && (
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
  const [tab, setTab] = useState<VistaEstado>("pendiente");
  const { data: traslados = [], isLoading } = useTrasladosVista(tab);
  const [recepcionarTarget, setRecepcionarTarget] = useState<Traslado | null>(null);
  const [detalleTarget, setDetalleTarget] = useState<Traslado | null>(null);
  const [action, setAction] = useState<ActionDialog>(null);

  const prepararM = useMarcarPreparado();
  const iniciarM = useIniciarTraslado();
  const llegadaM = useConfirmarLlegada();

  return (
    <AppLayout>
      <div className="p-6 space-y-6">
        <div>
          <h1 className="text-2xl font-display font-bold flex items-center gap-2">
            <Truck className="h-6 w-6 text-primary" /> Traslados internos
          </h1>
          <p className="text-sm text-muted-foreground">
            Flujo simplificado: <b>Pendiente</b> → <b>En tránsito</b> → <b>Recepcionado</b>.
            Cada paso registra usuario, fecha y comentario.
          </p>
        </div>

        <Tabs value={tab} onValueChange={(v) => setTab(v as VistaEstado)}>
          <TabsList className="flex-wrap h-auto">
            <TabsTrigger value="pendiente">Pendientes</TabsTrigger>
            <TabsTrigger value="en_transito">En tránsito</TabsTrigger>
            <TabsTrigger value="recepcionado">Recepcionados</TabsTrigger>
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
            // Si está en 'pendiente', el trigger DB exige pasar primero por 'preparado'
            // (genera el movimiento EN TRÁNSITO en origen). Encadenamos las transiciones.
            if (action.traslado.estado === "pendiente") {
              await prepararM.mutateAsync({ id, comentario });
            }
            await iniciarM.mutateAsync({ id, comentario });
          }}
        />
      )}
    </AppLayout>
  );
}
