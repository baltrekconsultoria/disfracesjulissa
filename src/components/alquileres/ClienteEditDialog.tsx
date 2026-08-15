import { useEffect, useState } from "react";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter, DialogDescription } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useUpdateCliente, type Cliente } from "@/hooks/useClientes";
import { docValido, motivosFichaIncompleta, telefonoValido } from "@/lib/cliente";
import { toast } from "sonner";

interface Props {
  cliente: Partial<Cliente> & { id: string } | null;
  open: boolean;
  onClose: () => void;
  onSaved?: (cliente: Cliente) => void;
}

export default function ClienteEditDialog({ cliente, open, onClose, onSaved }: Props) {
  const update = useUpdateCliente();
  const [form, setForm] = useState({ nombre: "", dni: "", telefono: "", direccion: "" });

  useEffect(() => {
    if (open && cliente) {
      setForm({
        nombre: (cliente.nombre ?? "").toUpperCase(),
        dni: cliente.dni ?? "",
        telefono: cliente.telefono ?? "",
        direccion: (cliente.direccion ?? "").toUpperCase(),
      });
    }
  }, [open, cliente?.id]);

  const faltantes = motivosFichaIncompleta(form);

  const handleSave = async () => {
    if (!cliente) return;
    if (!form.nombre.trim()) { toast.error("El nombre es obligatorio"); return; }
    if (!docValido(form.dni)) { toast.error("Ingrese un DNI válido (8 dígitos) o CE/pasaporte"); return; }
    if (!telefonoValido(form.telefono)) { toast.error("Ingrese un teléfono válido"); return; }
    try {
      const saved = await update.mutateAsync({
        id: cliente.id,
        nombre: form.nombre.toUpperCase().trim(),
        dni: form.dni.trim().toUpperCase(),
        telefono: form.telefono.replace(/\s+/g, "").trim(),
        direccion: form.direccion.toUpperCase().trim() || null,
      } as any);
      onSaved?.(saved as Cliente);
      onClose();
    } catch {
      /* toast en el hook */
    }
  };

  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>Editar datos del cliente</DialogTitle>
          <DialogDescription>
            Los cambios se reflejan en los contratos existentes de este cliente. Vuelve a
            imprimir el contrato y reintenta el envío por WhatsApp después de guardar.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-3">
          <div>
            <Label>Nombre completo *</Label>
            <Input
              value={form.nombre}
              onChange={(e) => setForm({ ...form, nombre: e.target.value.toUpperCase() })}
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <Label>DNI / CE *</Label>
              <Input value={form.dni} onChange={(e) => setForm({ ...form, dni: e.target.value.toUpperCase() })} />
            </div>
            <div>
              <Label>Teléfono *</Label>
              <Input value={form.telefono} onChange={(e) => setForm({ ...form, telefono: e.target.value })} />
            </div>
          </div>
          <div>
            <Label>Dirección</Label>
            <Input
              value={form.direccion}
              onChange={(e) => setForm({ ...form, direccion: e.target.value.toUpperCase() })}
            />
          </div>
          {faltantes.length > 0 && (
            <p className="text-xs text-warning">Falta completar: {faltantes.join(", ")}.</p>
          )}
        </div>

        <DialogFooter>
          <Button variant="ghost" onClick={onClose}>Cancelar</Button>
          <Button onClick={handleSave} disabled={update.isPending || faltantes.length > 0}>
            Guardar datos
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
