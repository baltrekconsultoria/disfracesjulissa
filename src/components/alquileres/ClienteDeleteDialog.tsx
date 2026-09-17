import { useEffect, useState } from "react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { AlertTriangle, Loader2 } from "lucide-react";
import {
  useArchiveCliente,
  useClienteUsage,
  useDeleteCliente,
  type Cliente,
} from "@/hooks/useClientes";

interface Props {
  cliente: (Partial<Cliente> & { id: string }) | null;
  open: boolean;
  onClose: () => void;
  onDeleted?: (clienteId: string) => void;
}

export default function ClienteDeleteDialog({ cliente, open, onClose, onDeleted }: Props) {
  const [confirmText, setConfirmText] = useState("");
  const usage = useClienteUsage(open ? cliente?.id ?? null : null);
  const del = useDeleteCliente();
  const archive = useArchiveCliente();

  useEffect(() => {
    if (open) setConfirmText("");
  }, [open, cliente?.id]);

  if (!cliente) return null;

  const nombre = (cliente.nombre ?? "").trim();
  const nombreOk = confirmText.trim().toUpperCase() === nombre.toUpperCase() && !!nombre;
  const enCurso = usage.data?.enCurso ?? 0;
  const bloqueado = enCurso > 0;
  const pending = del.isPending || archive.isPending;

  const handleDelete = async () => {
    await del.mutateAsync({ clienteId: cliente.id });
    onDeleted?.(cliente.id);
    onClose();
  };

  const handleArchive = async () => {
    await archive.mutateAsync({ clienteId: cliente.id });
    onDeleted?.(cliente.id);
    onClose();
  };

  return (
    <Dialog open={open} onOpenChange={(o) => !o && !pending && onClose()}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <AlertTriangle className="h-4 w-4 text-destructive" />
            Eliminar cliente
          </DialogTitle>
          <DialogDescription>
            {nombre} · {cliente.dni || "Sin documento"}
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-3 text-sm">
          {usage.isLoading ? (
            <p className="text-muted-foreground flex items-center gap-2">
              <Loader2 className="h-4 w-4 animate-spin" /> Revisando su historial…
            </p>
          ) : bloqueado ? (
            <div className="rounded-md border border-destructive/40 bg-destructive/5 p-3">
              <p className="font-medium text-destructive">
                No se puede eliminar: tiene {enCurso} alquiler(es) en curso.
              </p>
              <p className="text-xs text-muted-foreground mt-1">
                Cierra o anula esos contratos primero. Mientras tanto puedes ocultarlo de la
                lista sin borrar nada.
              </p>
            </div>
          ) : (
            <div className="rounded-md border border-destructive/40 bg-destructive/5 p-3 space-y-1">
              <p className="font-medium text-destructive">
                Se eliminará de raíz y no se puede deshacer.
              </p>
              <p className="text-xs text-muted-foreground">
                Se borrarán: {usage.data?.contratos ?? 0} contrato(s),{" "}
                {usage.data?.alquileres ?? 0} alquiler(es) y sus pagos y envíos asociados.
              </p>
            </div>
          )}

          {!bloqueado && !usage.isLoading && (
            <div>
              <Label className="text-xs">
                Escribe el nombre exacto para confirmar: <b>{nombre}</b>
              </Label>
              <Input
                value={confirmText}
                onChange={(e) => setConfirmText(e.target.value)}
                placeholder={nombre}
                autoFocus
              />
            </div>
          )}
        </div>

        <DialogFooter className="gap-2 sm:gap-2">
          <Button variant="ghost" onClick={onClose} disabled={pending}>
            Cancelar
          </Button>
          <Button variant="outline" onClick={handleArchive} disabled={pending}>
            Ocultar de la lista
          </Button>
          <Button
            variant="destructive"
            onClick={handleDelete}
            disabled={pending || bloqueado || !nombreOk || usage.isLoading}
          >
            {del.isPending && <Loader2 className="h-4 w-4 animate-spin mr-1" />}
            Eliminar definitivamente
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
