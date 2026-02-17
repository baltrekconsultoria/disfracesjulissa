import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Separator } from "@/components/ui/separator";
import StatusBadge from "./StatusBadge";
import type { Disfraz } from "@/hooks/useDisfraces";
import { CATEGORIAS } from "@/hooks/useDisfraces";
import { Pencil, Trash2, RotateCcw } from "lucide-react";

interface Props {
  open: boolean;
  onClose: () => void;
  disfraz: Disfraz | null;
  onEdit: (d: Disfraz) => void;
  onDelete: (id: string) => void;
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
  if (!disfraz) return null;

  const categoriaLabel = CATEGORIAS.find((c) => c.value === disfraz.categoria)?.label ?? disfraz.categoria;

  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle className="font-display text-xl flex items-center gap-3">
            {disfraz.nombre}
            <StatusBadge estado={disfraz.estado} />
          </DialogTitle>
          <p className="text-sm text-muted-foreground font-mono">{disfraz.codigo}</p>
        </DialogHeader>

        <Separator />

        <dl className="grid grid-cols-2 gap-4">
          <Field label="Categoría" value={categoriaLabel} />
          <Field label="Talla" value={disfraz.talla} />
          <Field label="Color principal" value={disfraz.color_principal} />
          <Field label="Estado" value={undefined} />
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

        <dl className="grid grid-cols-2 gap-4 text-xs text-muted-foreground">
          <Field label="Alta" value={new Date(disfraz.fecha_alta).toLocaleDateString("es-PE")} />
          <Field label="Baja" value={disfraz.fecha_baja ? new Date(disfraz.fecha_baja).toLocaleDateString("es-PE") : null} />
        </dl>

        <div className="flex justify-end gap-2 pt-2">
          {disfraz.activo ? (
            <>
              <Button variant="outline" size="sm" onClick={() => onEdit(disfraz)}>
                <Pencil className="mr-1.5 h-3.5 w-3.5" />
                Editar
              </Button>
              <Button variant="destructive" size="sm" onClick={() => { onDelete(disfraz.id); onClose(); }}>
                <Trash2 className="mr-1.5 h-3.5 w-3.5" />
                Dar de Baja
              </Button>
            </>
          ) : (
            <Button variant="outline" size="sm" onClick={() => { onReactivate(disfraz.id); onClose(); }}>
              <RotateCcw className="mr-1.5 h-3.5 w-3.5" />
              Reactivar
            </Button>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
