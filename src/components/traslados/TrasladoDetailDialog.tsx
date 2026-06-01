import { format } from "date-fns";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Badge } from "@/components/ui/badge";
import { Separator } from "@/components/ui/separator";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Package, Truck, MapPin, CheckCircle2, MessageSquare, User } from "lucide-react";
import PiezasList from "@/components/inventory/PiezasList";
import { useDisfraz } from "@/hooks/useDisfraces";
import {
  useTrasladoComentarios,
  type Traslado,
  COMENTARIO_ROL_LABELS,
} from "@/hooks/useTraslados";

interface Props {
  open: boolean;
  onClose: () => void;
  traslado: Traslado | null;
}

function TimelineRow({
  icon: Icon,
  label,
  user,
  date,
  active,
}: {
  icon: React.ElementType;
  label: string;
  user?: string | null;
  date?: string | null;
  active: boolean;
}) {
  return (
    <div className={`flex items-start gap-3 ${active ? "" : "opacity-40"}`}>
      <div className={`mt-0.5 rounded-full p-1.5 ${active ? "bg-primary/10 text-primary" : "bg-muted text-muted-foreground"}`}>
        <Icon className="h-3.5 w-3.5" />
      </div>
      <div className="flex-1 text-xs">
        <p className="font-medium">{label}</p>
        {active && (
          <p className="text-muted-foreground">
            {user ?? "—"}
            {date && ` · ${format(new Date(date), "dd/MM/yyyy HH:mm")}`}
          </p>
        )}
      </div>
    </div>
  );
}

export default function TrasladoDetailDialog({ open, onClose, traslado }: Props) {
  const { data: disfraz } = useDisfraz(traslado?.disfraz_id ?? null);
  const { data: comentarios = [] } = useTrasladoComentarios(traslado?.id ?? null);

  if (!traslado) return null;

  return (
    <Dialog open={open} onOpenChange={onClose}>
      <DialogContent className="max-w-3xl max-h-[90vh] p-0">
        <DialogHeader className="px-6 pt-6">
          <DialogTitle className="flex items-center gap-2">
            <Truck className="h-5 w-5 text-primary" />
            Detalle del traslado
          </DialogTitle>
        </DialogHeader>
        <ScrollArea className="max-h-[80vh]">
          <div className="px-6 pb-6 space-y-5">
            {/* Disfraz */}
            <div className="rounded-md border p-3 bg-muted/30 flex gap-3 items-start">
              {disfraz?.imagen_url && (
                <img src={disfraz.imagen_url} alt="" className="h-16 w-16 rounded object-cover" />
              )}
              <div className="flex-1 min-w-0">
                <p className="text-sm font-medium">{disfraz?.nombre ?? traslado.disfraces?.nombre}</p>
                <p className="text-xs font-mono text-muted-foreground">
                  {disfraz?.sku ?? traslado.disfraces?.sku}
                </p>
                <p className="text-xs mt-1">
                  <span className="font-medium">{traslado.almacen_origen?.nombre}</span>
                  {" → "}
                  <span className="font-medium">{traslado.almacen_destino?.nombre}</span>
                </p>
                {traslado.ubicacion_destino_final && (
                  <p className="text-[11px] text-muted-foreground">
                    Final: {traslado.ubicacion_destino_final.path}
                  </p>
                )}
              </div>
              <Badge variant="outline" className="capitalize">{traslado.prioridad}</Badge>
            </div>

            {/* Timeline */}
            <div>
              <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground mb-2">
                Línea de tiempo
              </p>
              <div className="space-y-2 rounded-md border p-3">
                <TimelineRow
                  icon={MessageSquare}
                  label="Solicitado"
                  user={traslado.solicitante_profile?.nombre_completo}
                  date={traslado.fecha_solicitud}
                  active
                />
                <TimelineRow
                  icon={Package}
                  label="Preparado / empacado en origen"
                  user={traslado.preparador_profile?.nombre_completo}
                  date={traslado.fecha_preparado}
                  active={!!traslado.fecha_preparado}
                />
                <TimelineRow
                  icon={Truck}
                  label="En tránsito"
                  user={traslado.trasladador_profile?.nombre_completo}
                  date={traslado.fecha_inicio_traslado}
                  active={!!traslado.fecha_inicio_traslado}
                />
                <TimelineRow
                  icon={MapPin}
                  label="Llegada al almacén destino"
                  user={traslado.receptor_destino_profile?.nombre_completo}
                  date={traslado.fecha_recibido_destino}
                  active={!!traslado.fecha_recibido_destino}
                />
                <TimelineRow
                  icon={CheckCircle2}
                  label="Recepcionado (ubicación final)"
                  user={traslado.recepcionador_profile?.nombre_completo}
                  date={traslado.fecha_recepcion}
                  active={!!traslado.fecha_recepcion}
                />
              </div>
            </div>

            {/* Comentarios */}
            <div>
              <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground mb-2">
                Comentarios por rol ({comentarios.length})
              </p>
              {comentarios.length === 0 ? (
                <p className="text-xs text-muted-foreground italic">Sin comentarios registrados aún.</p>
              ) : (
                <ul className="space-y-2">
                  {comentarios.map((c) => (
                    <li key={c.id} className="rounded-md border p-2 bg-card text-xs">
                      <div className="flex items-center justify-between mb-1">
                        <Badge variant="secondary" className="text-[10px]">
                          {COMENTARIO_ROL_LABELS[c.rol]}
                        </Badge>
                        <span className="text-muted-foreground">
                          {format(new Date(c.created_at), "dd/MM/yyyy HH:mm")}
                        </span>
                      </div>
                      <p className="text-foreground whitespace-pre-wrap">{c.comentario}</p>
                      <p className="text-[10px] text-muted-foreground mt-1 flex items-center gap-1">
                        <User className="h-2.5 w-2.5" /> {c.autor?.nombre_completo ?? "—"}
                      </p>
                    </li>
                  ))}
                </ul>
              )}
            </div>

            <Separator />

            {/* Piezas — checklist para asegurar el traslado */}
            {disfraz && (
              <div>
                <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground mb-2">
                  Piezas / accesorios a contemplar en el traslado
                </p>
                <div className="rounded-md border p-3 bg-card">
                  <PiezasList disfrazId={disfraz.id} readonly />
                </div>
              </div>
            )}

            {traslado.notas && (
              <div className="text-xs">
                <p className="font-semibold uppercase tracking-wider text-muted-foreground mb-1">Notas</p>
                <p className="rounded-md border p-2 bg-muted/30">{traslado.notas}</p>
              </div>
            )}
          </div>
        </ScrollArea>
      </DialogContent>
    </Dialog>
  );
}
