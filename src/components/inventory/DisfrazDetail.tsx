import { useState } from "react";
import { usePermissions } from "@/hooks/usePermissions";
import { QRCodeSVG } from "qrcode.react";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Dialog, DialogContent, DialogHeader, DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Separator } from "@/components/ui/separator";
import { Card, CardContent } from "@/components/ui/card";
import CondicionBadge from "./CondicionBadge";
import EstadoBadge from "./EstadoBadge";
import PiezasList from "./PiezasList";
import BajaDialog from "./BajaDialog";
import QRLabelPrint from "./QRLabelPrint";
import type { Disfraz, HermanaUnidad } from "@/hooks/useDisfraces";
import { CATEGORIAS, GENEROS, usePiezas, useHermanas } from "@/hooks/useDisfraces";
import { useUbicaciones } from "@/hooks/useUbicaciones";
import { useAuditInfo } from "@/hooks/useAuditInfo";
import {
  Pencil, Trash2, RotateCcw, Printer, Building2, Layers, DoorOpen,
  Calendar, ImageIcon, Clock, UserCircle, Eye, Layers3,
} from "lucide-react";


interface Props {
  open: boolean;
  onClose: () => void;
  disfraz: Disfraz | null;
  loading?: boolean;
  onEdit: (d: Disfraz) => void;
  onDelete: (id: string, reason?: string) => void;
  onReactivate: (id: string) => void;
  onNavigateSibling?: (d: Disfraz) => void;
}


function Field({ label, value, icon: Icon }: { label: string; value: string | null | undefined; icon?: React.ElementType }) {
  return (
    <div className="min-w-0">
      <dt className="text-[11px] font-medium text-muted-foreground uppercase tracking-wider flex items-center gap-1">
        {Icon && <Icon className="h-3 w-3" />}
        {label}
      </dt>
      <dd className="mt-0.5 text-sm text-foreground truncate">{value || "—"}</dd>
    </div>
  );
}

const UBICACION_ICONS: Record<string, React.ElementType> = {
  almacen: Building2,
  piso: Layers,
  cuarto: DoorOpen,
};

function UbicacionBreadcrumb({ ubicacionId, ubicaciones }: { ubicacionId: string | null; ubicaciones: any[] | undefined }) {
  if (!ubicacionId || !ubicaciones) return <span className="text-sm text-muted-foreground">Sin asignar</span>;

  // Build path from cuarto up to almacen
  const chain: { nombre: string; tipo: string }[] = [];
  let current = ubicaciones.find((u) => u.id === ubicacionId);
  while (current) {
    chain.unshift({ nombre: current.nombre, tipo: current.tipo });
    current = current.parent_id ? ubicaciones.find((u) => u.id === current!.parent_id) : null;
  }

function HermanasBlock({
  hermanas, currentId, ubicaciones, onNavigate,
}: {
  hermanas: HermanaUnidad[];
  currentId: string;
  ubicaciones: any[] | undefined;
  onNavigate?: (d: any) => void;
}) {
  // Group by status
  const byEstado = hermanas.reduce<Record<string, number>>((acc, h) => {
    acc[h.estado_alquiler] = (acc[h.estado_alquiler] ?? 0) + 1;
    return acc;
  }, {});
  const estadoLabels: Record<string, string> = {
    nuevo: "Nuevo", disponible: "Disponible", alquilado: "Alquilado",
    reservado: "Reservado", devuelto: "Devuelto", observado: "Observado",
    perdido: "Perdido", vencido: "Vencido", de_baja: "De Baja",
    dañado: "Dañado", canje: "Canje",
  };

  const shortLoc = (id: string | null) => {
    if (!id || !ubicaciones) return "—";
    const node = ubicaciones.find((u) => u.id === id);
    if (!node) return "—";
    const parts = (node.path as string).split(" > ");
    return parts.length > 2 ? `…${parts.slice(-2).join(" › ")}` : parts.join(" › ");
  };

  return (
    <div>
      <div className="flex items-center justify-between mb-3">
        <h3 className="text-sm font-semibold text-foreground flex items-center gap-2">
          <Layers3 className="h-4 w-4 text-primary" />
          Unidades de este disfraz
        </h3>
        <span className="text-xs font-medium bg-primary/10 text-primary px-2 py-0.5 rounded-full">
          {hermanas.length} unidades
        </span>
      </div>

      {/* Resumen por estado */}
      <div className="flex flex-wrap gap-2 mb-3">
        {Object.entries(byEstado).map(([estado, count]) => (
          <div key={estado} className="flex items-center gap-1.5 text-xs">
            <EstadoBadge estado={estado as any} />
            <span className="text-muted-foreground">×{count}</span>
          </div>
        ))}
      </div>

      {/* Lista compacta */}
      <Card className="bg-muted/20">
        <CardContent className="p-2">
          <div className="max-h-56 overflow-y-auto divide-y divide-border/50">
            {hermanas.map((h) => {
              const isCurrent = h.id === currentId;
              return (
                <div
                  key={h.id}
                  className={`flex items-center gap-3 py-1.5 px-2 rounded ${isCurrent ? "bg-primary/5" : "hover:bg-muted/50"}`}
                >
                  <span className="font-mono text-xs text-muted-foreground w-[88px] shrink-0 flex items-center gap-1">
                    {isCurrent && <span className="h-1.5 w-1.5 rounded-full bg-primary" aria-label="actual" />}
                    {h.sku}
                  </span>
                  <div className="shrink-0">
                    <EstadoBadge estado={h.estado_alquiler} />
                  </div>
                  <span className="text-xs text-muted-foreground truncate flex-1" title={ubicaciones?.find((u) => u.id === h.ubicacion_id)?.path}>
                    {shortLoc(h.ubicacion_id)}
                  </span>
                  {!isCurrent && onNavigate && (
                    <Button
                      variant="ghost"
                      size="sm"
                      className="h-6 w-6 p-0 shrink-0"
                      onClick={() => onNavigate(h)}
                      title="Ver esta unidad"
                    >
                      <Eye className="h-3.5 w-3.5" />
                    </Button>
                  )}
                </div>
              );
            })}
          </div>
        </CardContent>
      </Card>
    </div>
  );
}


  return (
    <div className="flex items-center gap-1.5 flex-wrap">
      {chain.map((node, i) => {
        const Icon = UBICACION_ICONS[node.tipo] ?? Building2;
        return (
          <span key={i} className="flex items-center gap-1">
            {i > 0 && <span className="text-muted-foreground/50">›</span>}
            <Icon className="h-3.5 w-3.5 text-muted-foreground" />
            <span className={`text-sm ${i === chain.length - 1 ? "font-medium text-foreground" : "text-muted-foreground"}`}>
              {node.nombre}
            </span>
          </span>
        );
      })}
    </div>
  );
}

export default function DisfrazDetail({ open, onClose, disfraz, loading, onEdit, onDelete, onReactivate, onNavigateSibling }: Props) {
  const { hasPermission } = usePermissions();
  const canWrite = hasPermission("inventario", "write");
  const { data: ubicaciones } = useUbicaciones();
  const { data: piezasData } = usePiezas(disfraz?.id ?? null);
  const { data: auditInfo } = useAuditInfo(disfraz?.id ?? null);
  const { data: hermanas } = useHermanas(disfraz);
  const [showBaja, setShowBaja] = useState(false);
  const [showQRLabel, setShowQRLabel] = useState(false);

  // Show skeleton while loading from QR scan
  if (loading && !disfraz) {
    return (
      <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
        <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto p-0">
          <DialogHeader className="px-6 pt-6 pb-0">
            <div className="flex items-start justify-between gap-4">
              <div className="min-w-0 flex-1 space-y-2">
                <Skeleton className="h-6 w-48" />
                <div className="flex items-center gap-2">
                  <Skeleton className="h-4 w-20" />
                  <Skeleton className="h-5 w-16 rounded-full" />
                </div>
              </div>
              <Skeleton className="h-[88px] w-[88px] rounded-lg shrink-0" />
            </div>
          </DialogHeader>
          <div className="px-6 py-4 space-y-5">
            <Skeleton className="w-full h-32 rounded-lg" />
            <div className="space-y-3">
              <Skeleton className="h-4 w-32" />
              <div className="grid grid-cols-3 gap-4">
                {Array.from({ length: 6 }).map((_, i) => (
                  <div key={i} className="space-y-1">
                    <Skeleton className="h-3 w-16" />
                    <Skeleton className="h-4 w-24" />
                  </div>
                ))}
              </div>
            </div>
          </div>
        </DialogContent>
      </Dialog>
    );
  }

  if (!disfraz) return null;

  const categoriaLabel = CATEGORIAS.find((c) => c.value === disfraz.categoria)?.label ?? disfraz.categoria;
  const generoLabel = GENEROS.find((g) => g.value === disfraz.genero)?.label ?? disfraz.genero;

  return (
    <>
      <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
        <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto p-0">
          {/* Header */}
          <DialogHeader className="px-6 pt-6 pb-0">
            <div className="flex items-start justify-between gap-4">
              <div className="min-w-0 flex-1">
                <DialogTitle className="font-display text-xl leading-tight">
                  {disfraz.nombre}
                </DialogTitle>
                <div className="flex items-center gap-2 mt-2 flex-wrap">
                  <span className="text-sm font-mono text-muted-foreground">{disfraz.sku}</span>
                  <EstadoBadge estado={disfraz.estado_alquiler} />
                  <CondicionBadge condicion={disfraz.condicion_general} />
                </div>
              </div>
              {/* QR mini */}
              <div className="shrink-0 p-2 bg-card border rounded-lg">
                <QRCodeSVG value={disfraz.id} size={72} level="M" />
              </div>
            </div>
          </DialogHeader>

          {/* Actions bar */}
          <div className="px-6 py-3 flex items-center gap-2 border-b bg-muted/30">
            {disfraz.activo ? (
              <>
                {canWrite && (
                  <Button variant="outline" size="sm" onClick={() => onEdit(disfraz)}>
                    <Pencil className="mr-1.5 h-3.5 w-3.5" /> Editar
                  </Button>
                )}
                {canWrite && (
                  <Button variant="destructive" size="sm" onClick={() => setShowBaja(true)}>
                    <Trash2 className="mr-1.5 h-3.5 w-3.5" /> Dar de Baja
                  </Button>
                )}
              </>
            ) : canWrite ? (
              <Button variant="outline" size="sm" onClick={() => { onReactivate(disfraz.id); onClose(); }}>
                <RotateCcw className="mr-1.5 h-3.5 w-3.5" /> Reactivar
              </Button>
            ) : null}
            <Button variant="outline" size="sm" onClick={() => setShowQRLabel(true)}>
              <Printer className="mr-1.5 h-3.5 w-3.5" /> Imprimir QR
            </Button>
          </div>

          <div className="px-6 py-4 space-y-5">
            {/* Image placeholder */}
            {disfraz.imagen_url ? (
              <img
                src={disfraz.imagen_url}
                alt={disfraz.nombre}
                className="w-full max-h-48 object-cover rounded-lg bg-muted"
              />
            ) : (
              <div className="w-full h-32 rounded-lg bg-muted/40 border-2 border-dashed border-border flex items-center justify-center">
                <div className="text-center text-muted-foreground">
                  <ImageIcon className="h-8 w-8 mx-auto mb-1" />
                  <p className="text-xs">Sin imagen</p>
                </div>
              </div>
            )}

            {/* General info */}
            <div>
              <h3 className="text-sm font-semibold text-foreground mb-3">Información General</h3>
              <dl className="grid grid-cols-3 gap-4">
                <Field label="Disfraz" value={categoriaLabel} />
                {(disfraz.categoria as string) === "vestuario" ? (
                  <>
                    <Field label="Categoría" value={(disfraz as any).categoria_vestuario ?? "—"} />
                    <Field
                      label="Subcategorías"
                      value={
                        (disfraz as any).subcategorias?.length
                          ? (disfraz as any).subcategorias.join(", ")
                          : disfraz.subcategoria ?? "—"
                      }
                    />
                  </>
                ) : (
                  <Field label="Subcategoría" value={disfraz.subcategoria} />
                )}
                <Field label="Género" value={generoLabel} />
                <Field label="Talla" value={disfraz.talla} />
                <Field label="Temporada" value={disfraz.temporada} />
                <Field label="Condición" value={undefined} />
              </dl>
            </div>

            <Separator />

            {/* Unidades hermanas (mismo nombre + categoría + talla + género) */}
            {hermanas && hermanas.length > 1 && (
              <>
                <HermanasBlock
                  hermanas={hermanas}
                  currentId={disfraz.id}
                  ubicaciones={ubicaciones}
                  onNavigate={onNavigateSibling}
                />
                <Separator />
              </>
            )}

            {/* Ubicación */}
            <div>
              <h3 className="text-sm font-semibold text-foreground mb-2">Ubicación</h3>
              <Card className="bg-muted/30">
                <CardContent className="py-3 px-4">
                  <UbicacionBreadcrumb ubicacionId={disfraz.ubicacion_id} ubicaciones={ubicaciones} />
                </CardContent>
              </Card>
            </div>


            <Separator />

            {/* Piezas */}
            <div>
              <h3 className="text-sm font-semibold text-foreground mb-2">Piezas</h3>
              <PiezasList disfrazId={disfraz.id} />
            </div>

            {/* Descripción y notas */}
            {(disfraz.descripcion || disfraz.notas) && (
              <>
                <Separator />
                <div className="space-y-3">
                  {disfraz.descripcion && (
                    <div>
                      <h3 className="text-sm font-semibold text-foreground mb-1">Descripción</h3>
                      <p className="text-sm text-muted-foreground whitespace-pre-wrap">{disfraz.descripcion}</p>
                    </div>
                  )}
                  {disfraz.notas && (
                    <div>
                      <h3 className="text-sm font-semibold text-foreground mb-1">Notas internas</h3>
                      <p className="text-sm text-muted-foreground italic whitespace-pre-wrap">{disfraz.notas}</p>
                    </div>
                  )}
                </div>
              </>
            )}

            <Separator />

            {/* Fechas y trazabilidad */}
            <div>
              <h3 className="text-sm font-semibold text-foreground mb-3">Fechas y registro</h3>
              <dl className="grid grid-cols-2 sm:grid-cols-3 gap-4">
                <Field label="Fecha de alta" value={new Date(disfraz.fecha_alta).toLocaleDateString("es-PE")} icon={Calendar} />
                <Field label="Creado" value={new Date(disfraz.created_at).toLocaleDateString("es-PE")} icon={Clock} />
                <Field label="Registrado por" value={disfraz.created_by_profile?.nombre_completo ?? "—"} icon={UserCircle} />
                <Field label="Actualizado" value={new Date(disfraz.updated_at).toLocaleDateString("es-PE")} icon={Clock} />
                {auditInfo?.lastUpdate && (
                  <Field
                    label="Última modificación por"
                    value={`${auditInfo.lastUpdate.user_name ?? "—"} · ${new Date(auditInfo.lastUpdate.created_at).toLocaleDateString("es-PE")}`}
                    icon={Pencil}
                  />
                )}
                <Field
                  label="Baja"
                  value={disfraz.deactivated_at ? new Date(disfraz.deactivated_at).toLocaleDateString("es-PE") : null}
                  icon={Trash2}
                />
              </dl>
              {auditInfo?.lastBaja && (
                <div className="mt-3 p-3 rounded-md bg-destructive/5 border border-destructive/20">
                  <p className="text-xs font-medium text-destructive">Dado de baja por: {auditInfo.lastBaja.user_name ?? "Desconocido"}</p>
                  <p className="text-xs text-muted-foreground mt-0.5">
                    {new Date(auditInfo.lastBaja.created_at).toLocaleDateString("es-PE")}
                  </p>
                </div>
              )}
              {disfraz.deactivated_reason && (
                <div className="mt-2 p-3 rounded-md bg-destructive/5 border border-destructive/20">
                  <p className="text-xs font-medium text-destructive">Motivo de baja</p>
                  <p className="text-sm mt-0.5">{disfraz.deactivated_reason}</p>
                </div>
              )}
            </div>

            <Separator />

            {/* Historial placeholder */}
            <div className="p-4 rounded-lg border-2 border-dashed border-border bg-muted/20">
              <div className="flex items-center gap-2 text-muted-foreground">
                <Clock className="h-4 w-4" />
                <span className="text-sm font-medium">Historial de movimientos</span>
                <span className="text-xs bg-muted text-muted-foreground px-2 py-0.5 rounded-full ml-auto">Próximamente</span>
              </div>
              <p className="text-xs text-muted-foreground mt-1">
                Aquí se mostrará el registro completo de movimientos: cambios de ubicación, modificaciones, préstamos y devoluciones.
              </p>
            </div>
          </div>
        </DialogContent>
      </Dialog>

      <BajaDialog
        open={showBaja}
        onClose={() => setShowBaja(false)}
        onConfirm={(reason) => {
          onDelete(disfraz.id, reason);
          setShowBaja(false);
          onClose();
        }}
        nombre={disfraz.nombre}
      />

      <QRLabelPrint
        open={showQRLabel}
        onClose={() => setShowQRLabel(false)}
        disfrazId={disfraz.id}
        sku={disfraz.sku}
        nombre={disfraz.nombre}
        genero={generoLabel}
        talla={disfraz.talla || undefined}
        cantidadPiezas={piezasData?.length}
      />
    </>
  );
}
