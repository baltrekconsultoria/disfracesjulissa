import { useEffect, useState } from "react";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { FileSignature, Printer } from "lucide-react";
import { useGenerarContrato, type GarantiaTipo, type Alquiler } from "@/hooks/useAlquileres";
import { generarContratoPDFFromAlquiler } from "./ContractPDF";

interface Props {
  alquiler: Alquiler | null;
  open: boolean;
  onClose: () => void;
}

const toInputDate = (d?: string | null) => (d ? new Date(d).toISOString().slice(0, 10) : "");
const fromInputDate = (s: string) => (s ? new Date(s + "T12:00:00").toISOString() : null);

export default function GenerarContratoDialog({ alquiler, open, onClose }: Props) {
  const mut = useGenerarContrato();
  const [form, setForm] = useState({
    nombre: "", dni: "", telefono: "", direccion: "",
    garantia_tipo: "" as GarantiaTipo | "",
    garantia_doc: "",
    fecha_recoge: "", fecha_devuelve: "",
    total: "", a_cuenta: "",
    actividad: "", detalles: "", notas: "",
  });

  useEffect(() => {
    if (!alquiler) return;
    setForm({
      nombre: alquiler.clientes?.nombre ?? "",
      dni: alquiler.clientes?.dni ?? "",
      telefono: alquiler.clientes?.telefono ?? "",
      direccion: alquiler.clientes?.direccion ?? "",
      garantia_tipo: alquiler.garantia_tipo ?? "",
      garantia_doc: alquiler.garantia_doc ?? "",
      fecha_recoge: toInputDate(alquiler.fecha_recoge),
      fecha_devuelve: toInputDate(alquiler.fecha_devuelve),
      total: alquiler.total?.toString() ?? "",
      a_cuenta: alquiler.a_cuenta?.toString() ?? "",
      actividad: alquiler.actividad ?? "",
      detalles: alquiler.detalles ?? "",
      notas: alquiler.notas ?? "",
    });
  }, [alquiler]);

  if (!alquiler) return null;

  const set = (k: keyof typeof form, v: string) => setForm((f) => ({ ...f, [k]: v }));

  const handleConfirm = async () => {
    const updated = await mut.mutateAsync({
      id: alquiler.id,
      cliente: alquiler.cliente_id
        ? {
            id: alquiler.cliente_id,
            nombre: form.nombre,
            dni: form.dni || null,
            telefono: form.telefono || null,
            direccion: form.direccion || null,
          }
        : undefined,
      garantia_tipo: form.garantia_tipo || null,
      garantia_doc: form.garantia_doc.toUpperCase() || null,
      fecha_recoge: fromInputDate(form.fecha_recoge),
      fecha_devuelve: fromInputDate(form.fecha_devuelve),
      total: form.total ? Number(form.total) : null,
      a_cuenta: form.a_cuenta ? Number(form.a_cuenta) : null,
      actividad: form.actividad.toUpperCase() || null,
      detalles: form.detalles.toUpperCase() || null,
      notas: form.notas || null,
    });
    generarContratoPDFFromAlquiler(updated);
    onClose();
  };

  return (
    <Dialog open={open} onOpenChange={onClose}>
      <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <FileSignature className="h-5 w-5 text-primary" />
            Generar contrato definitivo — N° {alquiler.numero_contrato}
          </DialogTitle>
        </DialogHeader>

        <div className="space-y-4 text-sm">
          <p className="text-xs text-muted-foreground">
            Verifica y ajusta los datos antes de imprimir el contrato que firmará el cliente.
            Una vez generado, el contrato queda sellado en el sistema.
          </p>

          <section className="space-y-2">
            <h4 className="text-xs uppercase tracking-wide text-muted-foreground">Cliente</h4>
            <div className="grid grid-cols-2 gap-2">
              <div><Label>Nombre</Label><Input value={form.nombre} onChange={(e) => set("nombre", e.target.value.toUpperCase())} /></div>
              <div><Label>DNI</Label><Input value={form.dni} onChange={(e) => set("dni", e.target.value)} /></div>
              <div><Label>Teléfono</Label><Input value={form.telefono} onChange={(e) => set("telefono", e.target.value)} /></div>
              <div><Label>Dirección</Label><Input value={form.direccion} onChange={(e) => set("direccion", e.target.value.toUpperCase())} /></div>
            </div>
          </section>

          <section className="space-y-2">
            <h4 className="text-xs uppercase tracking-wide text-muted-foreground">Garantía</h4>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <Label>Tipo</Label>
                <Select value={form.garantia_tipo || "none"} onValueChange={(v) => set("garantia_tipo", v === "none" ? "" : v)}>
                  <SelectTrigger><SelectValue placeholder="—" /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="none">—</SelectItem>
                    <SelectItem value="dni">DNI</SelectItem>
                    <SelectItem value="brevete">Brevete</SelectItem>
                    <SelectItem value="pasaporte">Pasaporte</SelectItem>
                    <SelectItem value="otro">Otro</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div><Label>Documento</Label><Input value={form.garantia_doc} onChange={(e) => set("garantia_doc", e.target.value.toUpperCase())} /></div>
            </div>
          </section>

          <section className="space-y-2">
            <h4 className="text-xs uppercase tracking-wide text-muted-foreground">Fechas y montos</h4>
            <div className="grid grid-cols-2 gap-2">
              <div><Label>Recoge</Label><Input type="date" value={form.fecha_recoge} onChange={(e) => set("fecha_recoge", e.target.value)} /></div>
              <div><Label>Devuelve</Label><Input type="date" value={form.fecha_devuelve} onChange={(e) => set("fecha_devuelve", e.target.value)} /></div>
              <div><Label>Total S/</Label><Input type="number" step="0.01" value={form.total} onChange={(e) => set("total", e.target.value)} /></div>
              <div><Label>A cuenta S/</Label><Input type="number" step="0.01" value={form.a_cuenta} onChange={(e) => set("a_cuenta", e.target.value)} /></div>
            </div>
          </section>

          <section className="space-y-2">
            <h4 className="text-xs uppercase tracking-wide text-muted-foreground">Otros</h4>
            <div><Label>Actividad</Label><Input value={form.actividad} onChange={(e) => set("actividad", e.target.value.toUpperCase())} /></div>
            <div><Label>Detalles</Label><Textarea rows={2} value={form.detalles} onChange={(e) => set("detalles", e.target.value.toUpperCase())} /></div>
            <div><Label>Notas internas</Label><Textarea rows={2} value={form.notas} onChange={(e) => set("notas", e.target.value)} /></div>
          </section>
        </div>

        <DialogFooter className="gap-2">
          <Button variant="ghost" onClick={onClose}>Cancelar</Button>
          <Button onClick={handleConfirm} disabled={mut.isPending}>
            <Printer className="h-4 w-4 mr-2" />
            {mut.isPending ? "Generando…" : "Generar e imprimir contrato"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
