import { useState } from "react";
import { QRCodeSVG } from "qrcode.react";
import {
  Dialog, DialogContent, DialogHeader, DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Separator } from "@/components/ui/separator";
import CondicionBadge from "./CondicionBadge";
import EstadoBadge, { EstadoInfoTooltip } from "./EstadoBadge";
import PiezasList from "./PiezasList";
import BajaDialog from "./BajaDialog";
import type { Disfraz } from "@/hooks/useDisfraces";
import { CATEGORIAS, GENEROS } from "@/hooks/useDisfraces";
import { useUbicaciones } from "@/hooks/useUbicaciones";
import { Pencil, Trash2, RotateCcw, QrCode } from "lucide-react";

interface Props {
  open: boolean;
  onClose: () => void;
  disfraz: Disfraz | null;
  onEdit: (d: Disfraz) => void;
  onDelete: (id: string, reason?: string) => void;
  onReactivate: (id: string) => void;
}

function Field({ label, value }: { label: string; value: string | null | undefined }) {
  return (
    <div>
      <dt className="text-xs font-medium text-muted-foreground uppercase tracking-wider">{label}</dt>
      <dd className="mt-1 text-sm text-foreground">{value || "—"}</dd>
    </div>
  );
}

export default function DisfrazDetail({ open, onClose, disfraz, onEdit, onDelete, onReactivate }: Props) {
  const { data: ubicaciones } = useUbicaciones();
  const [showQR, setShowQR] = useState(false);
  const [showBaja, setShowBaja] = useState(false);

  if (!disfraz) return null;

  const categoriaLabel = CATEGORIAS.find((c) => c.value === disfraz.categoria)?.label ?? disfraz.categoria;
  const generoLabel = GENEROS.find((g) => g.value === disfraz.genero)?.label ?? disfraz.genero;
  const ubicacion = ubicaciones?.find((u) => u.id === disfraz.ubicacion_id);
  const ubicacionPath = ubicacion?.path;

  // Build hierarchical path display
  const ubicacionDisplay = ubicacionPath ?? "Sin asignar";

  // QR data: encode the disfraz ID for scanning
  const qrData = JSON.stringify({ id: disfraz.id, sku: disfraz.sku });

  return (
    <>
      <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
        <DialogContent className="max-w-lg max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="font-display text-xl flex items-center gap-3">
              {disfraz.nombre}
              <EstadoBadge estado={disfraz.estado_general} />
              <CondicionBadge condicion={disfraz.condicion_general} />
            </DialogTitle>
            <div className="flex items-center gap-3">
              <p className="text-sm text-muted-foreground font-mono">{disfraz.sku}</p>
              <EstadoInfoTooltip />
              <Button
                variant="ghost"
                size="sm"
                className="h-6 px-2 text-xs text-muted-foreground"
                onClick={() => setShowQR(!showQR)}
              >
                <QrCode className="h-3.5 w-3.5 mr-1" />
                QR
              </Button>
            </div>
          </DialogHeader>

          {showQR && (
            <div className="flex flex-col items-center py-3 bg-muted/30 rounded-lg">
              <QRCodeSVG value={qrData} size={160} level="M" />
              <p className="text-xs text-muted-foreground mt-2">{disfraz.sku}</p>
            </div>
          )}

          <Separator />

          <dl className="grid grid-cols-2 gap-4">
            <Field label="Categoría" value={categoriaLabel} />
            <Field label="Subcategoría" value={disfraz.subcategoria} />
            <Field label="Género" value={generoLabel} />
            <Field label="Talla" value={disfraz.talla} />
            <Field label="Temporada" value={disfraz.temporada} />
            <Field label="Ubicación" value={ubicacionDisplay} />
          </dl>

          {disfraz.descripcion && (
            <>
              <Separator />
              <div>
                <p className="text-xs font-medium text-muted-foreground uppercase tracking-wider mb-1">Descripción</p>
                <p className="text-sm">{disfraz.descripcion}</p>
              </div>
            </>
          )}

          {disfraz.notas && (
            <div>
              <p className="text-xs font-medium text-muted-foreground uppercase tracking-wider mb-1">Notas internas</p>
              <p className="text-sm text-muted-foreground italic">{disfraz.notas}</p>
            </div>
          )}

          <Separator />

          <PiezasList disfrazId={disfraz.id} />

          <Separator />

          <dl className="grid grid-cols-2 gap-4 text-xs text-muted-foreground">
            <Field label="Alta" value={new Date(disfraz.fecha_alta).toLocaleDateString("es-PE")} />
            <Field label="Baja" value={disfraz.deactivated_at ? new Date(disfraz.deactivated_at).toLocaleDateString("es-PE") : null} />
            {disfraz.deactivated_reason && <Field label="Motivo baja" value={disfraz.deactivated_reason} />}
          </dl>

          <div className="flex justify-end gap-2 pt-2">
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
