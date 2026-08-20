import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Badge } from "@/components/ui/badge";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import { ScrollArea } from "@/components/ui/scroll-area";
import { ArrowRight, CheckCircle2, Clock, Package, Truck, MapPin } from "lucide-react";
import {
  useTransferenciaItems,
  useTransferenciaComentarios,
  TRANSFERENCIA_ESTADO_LABELS,
  COMENTARIO_ROL_LABELS,
  type Transferencia,
  type TransferenciaComentarioRol,
} from "@/hooks/useTransferencias";
import { format } from "date-fns";
import DisfrazPiezasInline from "./DisfrazPiezasInline";
import { parseObservacion } from "@/lib/transferencias";

interface Props {
  open: boolean;
  onClose: () => void;
  transferencia: Transferencia | null;
}

export default function TransferenciaDetailDialog({ open, onClose, transferencia }: Props) {
  const { data: items = [] } = useTransferenciaItems(transferencia?.id ?? null);
  const { data: comentarios = [] } = useTransferenciaComentarios(transferencia?.id ?? null);

  if (!transferencia) return null;

  const hitos = [
    {
      label: "Solicitado",
      icon: Package,
      fecha: transferencia.fecha_solicitud,
      user: transferencia.solicitante_profile?.nombre_completo,
    },
    {
      label: "Preparado",
      icon: CheckCircle2,
      fecha: transferencia.fecha_preparado,
      user: transferencia.preparador_profile?.nombre_completo,
    },
    {
      label: "En tránsito",
      icon: Truck,
      fecha: transferencia.fecha_inicio_traslado,
      user: transferencia.trasladador_profile?.nombre_completo,
    },
    {
      label: "En destino",
      icon: MapPin,
      fecha: transferencia.fecha_recibido_destino,
      user: transferencia.receptor_destino_profile?.nombre_completo,
    },
    {
      label: "Recepcionado",
      icon: CheckCircle2,
      fecha: transferencia.fecha_recepcion,
      user: transferencia.recepcionador_profile?.nombre_completo,
    },
  ];

  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-3xl max-h-[90vh] overflow-hidden flex flex-col">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 flex-wrap">
            <span className="font-mono">{transferencia.codigo}</span>
            <Badge variant="outline">
              {TRANSFERENCIA_ESTADO_LABELS[transferencia.estado]}
            </Badge>
            <Badge variant="secondary">
              {transferencia.almacen_origen?.nombre}
              <ArrowRight className="h-3 w-3 mx-1" />
              {transferencia.almacen_destino?.nombre}
            </Badge>
            <Badge>{transferencia.total_items} items</Badge>
          </DialogTitle>
        </DialogHeader>

        <Tabs defaultValue="items" className="flex-1 overflow-hidden flex flex-col">
          <TabsList className="self-start">
            <TabsTrigger value="items">Items ({items.length})</TabsTrigger>
            <TabsTrigger value="timeline">Timeline</TabsTrigger>
            <TabsTrigger value="comentarios">Comentarios ({comentarios.length})</TabsTrigger>
          </TabsList>

          <TabsContent value="items" className="flex-1 overflow-auto">
            <div className="border rounded-md overflow-hidden">
              <table className="w-full text-sm">
                <thead className="bg-muted/50">
                  <tr>
                    <th className="text-left p-2">SKU</th>
                    <th className="text-left p-2">Nombre / Piezas</th>
                    <th className="text-left p-2">Checklist origen → destino</th>
                    <th className="text-left p-2">Destino final</th>
                  </tr>
                </thead>
                <tbody>
                  {items.map((it) => {
                    // R-T10: ambos snapshots se muestran por separado, nunca fusionados.
                    const snap = parseObservacion(it.observacion);
                    return (
                      <tr key={it.id} className="border-t align-top">
                        <td className="p-2 font-mono text-xs">{it.disfraces?.sku}</td>
                        <td className="p-2">
                          <div>{it.disfraces?.nombre}</div>
                          <DisfrazPiezasInline
                            disfrazId={it.disfraz_id}
                            observacion={it.observacion}
                          />
                          <div className="text-[11px] text-muted-foreground mt-0.5">
                            Origen: {it.ubicacion_origen?.path ?? "—"}
                          </div>
                        </td>
                        <td className="p-2 text-[11px] space-y-1">
                          <div>
                            <span className="font-semibold">Origen: </span>
                            {snap.origen.length ? (
                              <span className="text-warning">
                                {snap.origen.join(" · ").replace(/FALTA:\s*/gi, "")}
                              </span>
                            ) : (
                              <span className="text-success">completo</span>
                            )}
                          </div>
                          <div>
                            <span className="font-semibold">Destino: </span>
                            {snap.destino.length ? (
                              <span className="text-destructive">
                                {snap.destino.join(" · ").replace(/RECEP:\s*/gi, "")}
                              </span>
                            ) : it.ubicacion_destino_final_id ? (
                              <span className="text-success">conforme</span>
                            ) : (
                              <span className="text-muted-foreground italic">sin verificar</span>
                            )}
                          </div>
                        </td>
                        <td className="p-2 text-xs">
                          {it.ubicacion_destino_final ? (
                            <span className="text-success">{it.ubicacion_destino_final.path}</span>
                          ) : (
                            <span className="text-muted-foreground italic">— pendiente —</span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

          </TabsContent>

          <TabsContent value="timeline" className="flex-1 overflow-auto">
            <div className="space-y-3 py-2">
              {hitos.map((h, i) => {
                const Icon = h.icon;
                const done = !!h.fecha;
                return (
                  <div key={i} className="flex gap-3 items-start">
                    <div
                      className={`h-8 w-8 rounded-full flex items-center justify-center shrink-0 ${
                        done ? "bg-primary text-primary-foreground" : "bg-muted text-muted-foreground"
                      }`}
                    >
                      {done ? <Icon className="h-4 w-4" /> : <Clock className="h-4 w-4" />}
                    </div>
                    <div className="flex-1">
                      <p className="text-sm font-medium">{h.label}</p>
                      {done ? (
                        <p className="text-xs text-muted-foreground">
                          {format(new Date(h.fecha!), "dd/MM/yy HH:mm")} · {h.user ?? "—"}
                        </p>
                      ) : (
                        <p className="text-xs text-muted-foreground italic">Pendiente</p>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </TabsContent>

          <TabsContent value="comentarios" className="flex-1 overflow-auto">
            <ScrollArea className="h-full">
              <div className="space-y-2 py-2">
                {comentarios.length === 0 && (
                  <p className="text-sm text-muted-foreground text-center py-6">
                    No hay comentarios registrados.
                  </p>
                )}
                {comentarios.map((c: any) => (
                  <div key={c.id} className="border rounded-md p-3 bg-muted/30">
                    <div className="flex items-center justify-between text-xs text-muted-foreground mb-1">
                      <span>
                        <b>{COMENTARIO_ROL_LABELS[c.rol as TransferenciaComentarioRol] ?? c.rol}</b>
                        {" — "}
                        {c.autor?.nombre_completo ?? "—"}
                      </span>
                      <span>{format(new Date(c.created_at), "dd/MM/yy HH:mm")}</span>
                    </div>
                    <p className="text-sm whitespace-pre-wrap">{c.comentario}</p>
                  </div>
                ))}
              </div>
            </ScrollArea>
          </TabsContent>
        </Tabs>
      </DialogContent>
    </Dialog>
  );
}
