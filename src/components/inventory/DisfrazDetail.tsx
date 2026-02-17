import { useState, useRef } from "react";
import { QRCodeSVG } from "qrcode.react";
import {
  Dialog, DialogContent, DialogHeader, DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Separator } from "@/components/ui/separator";
import { Card, CardContent } from "@/components/ui/card";
import CondicionBadge from "./CondicionBadge";
import EstadoBadge, { EstadoInfoTooltip } from "./EstadoBadge";
import PiezasList from "./PiezasList";
import BajaDialog from "./BajaDialog";
import type { Disfraz } from "@/hooks/useDisfraces";
import { CATEGORIAS, GENEROS } from "@/hooks/useDisfraces";
import { useUbicaciones } from "@/hooks/useUbicaciones";
import {
  Pencil, Trash2, RotateCcw, Printer, Building2, Layers, DoorOpen,
  Calendar, ImageIcon, Clock,
} from "lucide-react";

interface Props {
  open: boolean;
  onClose: () => void;
  disfraz: Disfraz | null;
  onEdit: (d: Disfraz) => void;
  onDelete: (id: string, reason?: string) => void;
  onReactivate: (id: string) => void;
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

export default function DisfrazDetail({ open, onClose, disfraz, onEdit, onDelete, onReactivate }: Props) {
  const { data: ubicaciones } = useUbicaciones();
  const [showBaja, setShowBaja] = useState(false);
  const qrRef = useRef<HTMLDivElement>(null);

  if (!disfraz) return null;

  const categoriaLabel = CATEGORIAS.find((c) => c.value === disfraz.categoria)?.label ?? disfraz.categoria;
  const generoLabel = GENEROS.find((g) => g.value === disfraz.genero)?.label ?? disfraz.genero;
  // QR codifica SOLO el UUID — inmutable y único
  const qrData = disfraz.id;

  const handlePrint = () => {
    const svg = qrRef.current?.querySelector("svg");
    if (!svg) return;
    const svgData = new XMLSerializer().serializeToString(svg);
    const win = window.open("", "_blank", "width=400,height=500");
    if (!win) return;
    win.document.write(`
      <!DOCTYPE html>
      <html>
      <head><title>Etiqueta QR - ${disfraz.sku}</title>
      <style>
        * { margin: 0; padding: 0; box-sizing: border-box; }
        body { display: flex; flex-direction: column; align-items: center; justify-content: center; min-height: 100vh; font-family: system-ui, -apple-system, sans-serif; }
        .label { border: 2px dashed #ccc; padding: 16px 24px; border-radius: 8px; text-align: center; }
        .label svg { display: block; margin: 0 auto; }
        .sku { font-size: 20px; font-weight: 800; font-family: 'Courier New', monospace; margin-top: 10px; letter-spacing: 1px; }
        .name { font-size: 13px; color: #555; margin-top: 4px; max-width: 240px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
        .uuid { font-size: 8px; color: #aaa; margin-top: 6px; font-family: monospace; word-break: break-all; max-width: 200px; }
        @media print {
          body { padding: 0; }
          .label { border: none; padding: 0; }
          @page { size: 62mm 40mm; margin: 3mm; }
        }
        @media screen { .print-hint { margin-top: 20px; font-size: 12px; color: #999; } }
      </style>
      </head>
      <body>
        <div class="label">
          ${svgData}
          <div class="sku">${disfraz.sku}</div>
          <div class="name">${disfraz.nombre}</div>
          <div class="uuid">${disfraz.id}</div>
        </div>
        <p class="print-hint">Presiona Ctrl+P para imprimir</p>
      </body>
      </html>
    `);
    win.document.close();
    setTimeout(() => { win.print(); }, 300);
  };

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
                  <EstadoBadge estado={disfraz.estado_general} />
                  <CondicionBadge condicion={disfraz.condicion_general} />
                </div>
              </div>
              {/* QR mini */}
              <div ref={qrRef} className="shrink-0 p-2 bg-card border rounded-lg">
                <QRCodeSVG value={qrData} size={72} level="M" />
              </div>
            </div>
          </DialogHeader>

          {/* Actions bar */}
          <div className="px-6 py-3 flex items-center gap-2 border-b bg-muted/30">
            {disfraz.activo ? (
              <>
                <Button variant="outline" size="sm" onClick={() => onEdit(disfraz)}>
                  <Pencil className="mr-1.5 h-3.5 w-3.5" /> Editar
                </Button>
                <Button variant="destructive" size="sm" onClick={() => setShowBaja(true)}>
                  <Trash2 className="mr-1.5 h-3.5 w-3.5" /> Dar de Baja
                </Button>
              </>
            ) : (
              <Button variant="outline" size="sm" onClick={() => { onReactivate(disfraz.id); onClose(); }}>
                <RotateCcw className="mr-1.5 h-3.5 w-3.5" /> Reactivar
              </Button>
            )}
            <Button variant="outline" size="sm" onClick={handlePrint}>
              <Printer className="mr-1.5 h-3.5 w-3.5" /> Imprimir QR
            </Button>
            <div className="ml-auto">
              <EstadoInfoTooltip />
            </div>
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
                <Field label="Categoría" value={categoriaLabel} />
                <Field label="Subcategoría" value={disfraz.subcategoria} />
                <Field label="Género" value={generoLabel} />
                <Field label="Talla" value={disfraz.talla} />
                <Field label="Temporada" value={disfraz.temporada} />
                <Field label="Condición" value={undefined} />
              </dl>
            </div>

            <Separator />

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

            {/* Fechas */}
            <div>
              <h3 className="text-sm font-semibold text-foreground mb-3">Fechas y registro</h3>
              <dl className="grid grid-cols-2 sm:grid-cols-4 gap-4">
                <Field label="Fecha de alta" value={new Date(disfraz.fecha_alta).toLocaleDateString("es-PE")} icon={Calendar} />
                <Field label="Creado" value={new Date(disfraz.created_at).toLocaleDateString("es-PE")} icon={Clock} />
                <Field label="Actualizado" value={new Date(disfraz.updated_at).toLocaleDateString("es-PE")} icon={Clock} />
                <Field
                  label="Baja"
                  value={disfraz.deactivated_at ? new Date(disfraz.deactivated_at).toLocaleDateString("es-PE") : null}
                  icon={Trash2}
                />
              </dl>
              {disfraz.deactivated_reason && (
                <div className="mt-3 p-3 rounded-md bg-destructive/5 border border-destructive/20">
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
    </>
  );
}
