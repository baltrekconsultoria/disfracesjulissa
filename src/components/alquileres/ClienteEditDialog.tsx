import { useEffect, useState } from "react";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter, DialogDescription } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useUpdateCliente, type Cliente } from "@/hooks/useClientes";
import { docValido, motivosFichaIncompleta, telefonoValido, normalizarDoc, DOC_CLIENTE_LABEL } from "@/lib/cliente";
import { PhoneInput } from "@/components/ui/phone-input";
import { normalizarTelefonoE164, mensajeErrorTelefono, detectarPais, PAIS_DEFECTO } from "@/lib/telefono";
import type { CountryCode } from "libphonenumber-js/min";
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
  const [paisTelefono, setPaisTelefono] = useState<CountryCode>(PAIS_DEFECTO);

  useEffect(() => {
    if (open && cliente) {
      setForm({
        nombre: (cliente.nombre ?? "").toUpperCase(),
        dni: cliente.dni ?? "",
        telefono: cliente.telefono ?? "",
        direccion: (cliente.direccion ?? "").toUpperCase(),
      });
      setPaisTelefono(detectarPais(cliente.telefono));
    }
  }, [open, cliente?.id]);

  const faltantes = motivosFichaIncompleta(form);

  const handleSave = async () => {
    if (!cliente) return;
    if (!form.nombre.trim()) { toast.error("El nombre es obligatorio"); return; }
    if (!docValido(form.dni)) { toast.error("Documento inválido: DNI 8 · CE 8-12 · RUC 11"); return; }
    if (!telefonoValido(form.telefono)) { toast.error(mensajeErrorTelefono(form.telefono, paisTelefono) ?? "Ingrese un teléfono válido"); return; }
    try {
      const saved = await update.mutateAsync({
        id: cliente.id,
        nombre: form.nombre.toUpperCase().trim(),
        dni: normalizarDoc(form.dni),
        telefono: normalizarTelefonoE164(form.telefono, paisTelefono),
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
            Este cambio actualiza la ficha para operaciones futuras. Los contratos ya firmados
            conservan los datos con los que fueron generados.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-3">
          <div>
            <Label>Nombre completo / Razón social *</Label>
            <Input
              value={form.nombre}
              onChange={(e) => setForm({ ...form, nombre: e.target.value.toUpperCase() })}
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <Label>{DOC_CLIENTE_LABEL} *</Label>
              <Input value={form.dni} maxLength={12} placeholder="DNI 8 · CE 8-12 · RUC 11" onChange={(e) => setForm({ ...form, dni: normalizarDoc(e.target.value).slice(0, 12) })} />
            </div>
            <div>
              <Label>Teléfono *</Label>
              <PhoneInput
                value={form.telefono}
                pais={paisTelefono}
                onChange={(v, p) => {
                  setForm({ ...form, telefono: v });
                  setPaisTelefono(p);
                }}
              />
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
