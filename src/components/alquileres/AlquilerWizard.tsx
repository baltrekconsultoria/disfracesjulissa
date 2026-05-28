import { useState, useMemo } from "react";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { AlertTriangle, FileText } from "lucide-react";
import DisfrazPicker from "./DisfrazPicker";
import ClientePicker from "./ClientePicker";
import { useCreateAlquiler, type GarantiaTipo } from "@/hooks/useAlquileres";
import { useAuth } from "@/hooks/useAuth";
import { useUbicaciones } from "@/hooks/useUbicaciones";
import { findAlmacenRoot } from "@/lib/almacenes";
import { useParametroNumero } from "@/hooks/useParametros";
import { generarContratoPDF, generarProformaPDF } from "./ContractPDF";
import type { Cliente } from "@/hooks/useClientes";
import { toast } from "sonner";

interface Props {
  open: boolean;
  onClose: () => void;
}

type Step = 1 | 2 | 3 | 4;

interface DisfrazSel {
  id: string;
  sku: string;
  nombre: string;
  talla: string | null;
  ubicacion_id: string | null;
  almacen_id: string | null;
  almacen_nombre: string | null;
  requiere_traslado: boolean;
}

export default function AlquilerWizard({ open, onClose }: Props) {
  const { profile } = useAuth();
  const { data: ubicaciones = [] } = useUbicaciones();
  const { valor: bufferDias } = useParametroNumero("traslado_buffer_dias", 2);
  const createAlquiler = useCreateAlquiler();

  const [step, setStep] = useState<Step>(1);
  const [disfraz, setDisfraz] = useState<DisfrazSel | null>(null);
  const [cliente, setCliente] = useState<Cliente | null>(null);
  const [form, setForm] = useState({
    actividad: "",
    detalles: "",
    fecha_recoge: "",
    fecha_devuelve: "",
    total: "",
    a_cuenta: "",
    garantia_tipo: "dni" as GarantiaTipo,
    garantia_doc: "",
    notas: "",
  });

  const almacenOperativoId = (profile as any)?.almacen_operativo_id ?? null;
  const almacenOperativo = useMemo(
    () => ubicaciones.find((u) => u.id === almacenOperativoId) ?? null,
    [ubicaciones, almacenOperativoId]
  );

  const minFechaRecoge = useMemo(() => {
    const d = new Date();
    if (disfraz?.requiere_traslado) d.setDate(d.getDate() + bufferDias);
    return d.toISOString().slice(0, 10);
  }, [disfraz, bufferDias]);

  const reset = () => {
    setStep(1);
    setDisfraz(null);
    setCliente(null);
    setForm({
      actividad: "", detalles: "", fecha_recoge: "", fecha_devuelve: "",
      total: "", a_cuenta: "", garantia_tipo: "dni", garantia_doc: "", notas: "",
    });
  };

  const handleClose = () => { reset(); onClose(); };

  const total = Number(form.total) || 0;
  const aCuenta = Number(form.a_cuenta) || 0;
  const resta = total - aCuenta;

  const canStep3 = !!disfraz && !!cliente;
  const canConfirm =
    canStep3 &&
    !!form.fecha_recoge &&
    !!form.fecha_devuelve &&
    !!form.garantia_doc.trim() &&
    aCuenta <= total;

  if (!almacenOperativoId) {
    return (
      <Dialog open={open} onOpenChange={handleClose}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Almacén operativo requerido</DialogTitle>
          </DialogHeader>
          <Alert variant="destructive">
            <AlertTriangle className="h-4 w-4" />
            <AlertDescription>
              Tu usuario no tiene un almacén operativo asignado. Pide al administrador que lo configure
              en el módulo Usuarios antes de crear contratos.
            </AlertDescription>
          </Alert>
        </DialogContent>
      </Dialog>
    );
  }

  const handleConfirm = async () => {
    if (!disfraz || !cliente) return;
    if (aCuenta > total) { toast.error("A cuenta no puede ser mayor al total"); return; }

    const fechaRecogeIso = new Date(form.fecha_recoge).toISOString();
    const fechaDevuelveIso = new Date(form.fecha_devuelve).toISOString();

    const trasladoPayload = disfraz.requiere_traslado
      ? {
          fecha_limite: new Date(
            new Date(fechaRecogeIso).getTime() - bufferDias * 24 * 3600 * 1000
          ).toISOString(),
          prioridad: "alta" as const,
        }
      : undefined;

    try {
      const created = await createAlquiler.mutateAsync({
        disfraz_id: disfraz.id,
        cliente_id: cliente.id,
        fecha_recoge: fechaRecogeIso,
        fecha_devuelve: fechaDevuelveIso,
        total: total || null,
        a_cuenta: aCuenta || null,
        garantia_tipo: form.garantia_tipo,
        garantia_doc: form.garantia_doc.trim().toUpperCase(),
        actividad: form.actividad.toUpperCase() || null,
        detalles: form.detalles.toUpperCase() || null,
        almacen_origen_id: disfraz.almacen_id,
        almacen_destino_id: almacenOperativoId,
        requiere_traslado: disfraz.requiere_traslado,
        notas: form.notas || null,
        traslado: trasladoPayload,
      });

      const baseData = {
        numero_contrato: created.numero_contrato,
        cliente: {
          nombre: cliente.nombre,
          telefono: cliente.telefono,
          direccion: cliente.direccion,
          dni: cliente.dni,
        },
        garantia_tipo: form.garantia_tipo,
        garantia_doc: form.garantia_doc,
        fecha: new Date(),
        alquiler_de: `${disfraz.sku} — ${disfraz.nombre}${disfraz.talla ? ` (Talla ${disfraz.talla})` : ""}`,
        detalles: form.detalles,
        total, a_cuenta: aCuenta,
        actividad: form.actividad,
        fecha_recoge: fechaRecogeIso,
        fecha_devuelve: fechaDevuelveIso,
      };

      if (disfraz.requiere_traslado && trasladoPayload) {
        generarProformaPDF({
          ...baseData,
          almacen_origen: disfraz.almacen_nombre,
          almacen_destino: almacenOperativo?.nombre ?? null,
          fecha_limite_traslado: trasladoPayload.fecha_limite,
        });
      } else {
        generarContratoPDF({ ...baseData, notas_traslado: null });
      }


      handleClose();
    } catch { /* toast handled in hook */ }
  };

  return (
    <Dialog open={open} onOpenChange={handleClose}>
      <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <FileText className="h-5 w-5 text-primary" />
            Nuevo contrato de alquiler — Paso {step} de 4
          </DialogTitle>
        </DialogHeader>

        <div className="flex gap-1 my-2">
          {[1, 2, 3, 4].map((n) => (
            <div key={n} className={`h-1 flex-1 rounded ${n <= step ? "bg-primary" : "bg-muted"}`} />
          ))}
        </div>

        {step === 1 && (
          <div className="space-y-3">
            <p className="text-sm text-muted-foreground">
              Selecciona un disfraz disponible. Tu almacén operativo es <b>{almacenOperativo?.nombre ?? "—"}</b>.
            </p>
            <DisfrazPicker
              almacenOperativoId={almacenOperativoId}
              onSelect={(d) => { setDisfraz(d); setStep(2); }}
            />
          </div>
        )}

        {step === 2 && (
          <div className="space-y-3">
            {disfraz && (
              <div className="rounded-md border bg-muted/30 p-3 text-sm">
                <p className="font-medium">{disfraz.nombre}</p>
                <p className="text-xs text-muted-foreground">{disfraz.sku} · {disfraz.almacen_nombre}</p>
                {disfraz.requiere_traslado && (
                  <Badge variant="outline" className="border-warning text-warning mt-2">
                    Requiere traslado interno
                  </Badge>
                )}
              </div>
            )}
            <ClientePicker onSelect={(c) => { setCliente(c); setStep(3); }} />
          </div>
        )}

        {step === 3 && (
          <div className="space-y-3">
            {disfraz?.requiere_traslado && (
              <Alert>
                <AlertTriangle className="h-4 w-4" />
                <AlertDescription>
                  Este disfraz está en <b>{disfraz.almacen_nombre}</b>. Requiere traslado interno
                  de <b>{bufferDias} día(s)</b>. La fecha mínima de recoge es <b>{new Date(minFechaRecoge).toLocaleDateString("es-PE")}</b>.
                </AlertDescription>
              </Alert>
            )}
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="sm:col-span-2">
                <Label>Actividad</Label>
                <Input value={form.actividad} onChange={(e) => setForm({ ...form, actividad: e.target.value.toUpperCase() })} />
              </div>
              <div className="sm:col-span-2">
                <Label>Detalles del disfraz</Label>
                <Textarea rows={2} value={form.detalles} onChange={(e) => setForm({ ...form, detalles: e.target.value.toUpperCase() })} />
              </div>
              <div>
                <Label>Fecha de recoge *</Label>
                <Input type="date" min={minFechaRecoge} value={form.fecha_recoge} onChange={(e) => setForm({ ...form, fecha_recoge: e.target.value })} />
              </div>
              <div>
                <Label>Fecha de devolución *</Label>
                <Input type="date" min={form.fecha_recoge || minFechaRecoge} value={form.fecha_devuelve} onChange={(e) => setForm({ ...form, fecha_devuelve: e.target.value })} />
              </div>
              <div>
                <Label>Total (S/)</Label>
                <Input type="number" step="0.01" value={form.total} onChange={(e) => setForm({ ...form, total: e.target.value })} />
              </div>
              <div>
                <Label>A cuenta (S/)</Label>
                <Input type="number" step="0.01" value={form.a_cuenta} onChange={(e) => setForm({ ...form, a_cuenta: e.target.value })} />
              </div>
              <div className="sm:col-span-2 rounded-md bg-muted/40 p-2 text-sm">
                Resta: <b>S/ {resta.toFixed(2)}</b>
              </div>
              <div>
                <Label>Garantía — Tipo *</Label>
                <Select value={form.garantia_tipo} onValueChange={(v) => setForm({ ...form, garantia_tipo: v as GarantiaTipo })}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="dni">DNI</SelectItem>
                    <SelectItem value="brevete">Brevete</SelectItem>
                    <SelectItem value="pasaporte">Pasaporte</SelectItem>
                    <SelectItem value="otro">Otro</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div>
                <Label>Garantía — N° documento *</Label>
                <Input value={form.garantia_doc} onChange={(e) => setForm({ ...form, garantia_doc: e.target.value.toUpperCase() })} />
              </div>
              <div className="sm:col-span-2">
                <Label>Notas internas</Label>
                <Textarea rows={2} value={form.notas} onChange={(e) => setForm({ ...form, notas: e.target.value })} />
              </div>
            </div>
          </div>
        )}

        {step === 4 && disfraz && cliente && (
          <div className="space-y-3 text-sm">
            <h3 className="font-medium">Resumen del contrato</h3>
            <div className="rounded-md border p-3 space-y-1">
              <p><b>Cliente:</b> {cliente.nombre} ({form.garantia_tipo.toUpperCase()} {form.garantia_doc})</p>
              <p><b>Disfraz:</b> {disfraz.sku} — {disfraz.nombre}</p>
              <p><b>Recoge:</b> {form.fecha_recoge} · <b>Devuelve:</b> {form.fecha_devuelve}</p>
              <p><b>Total:</b> S/ {total.toFixed(2)} · <b>A cuenta:</b> S/ {aCuenta.toFixed(2)} · <b>Resta:</b> S/ {resta.toFixed(2)}</p>
              {disfraz.requiere_traslado && (
                <p className="text-warning"><b>⚠ Traslado interno</b> desde {disfraz.almacen_nombre} → {almacenOperativo?.nombre}</p>
              )}
            </div>
            <p className="text-xs text-muted-foreground">
              {disfraz.requiere_traslado
                ? "Al confirmar se generará el N° de reserva, se solicitará el traslado interno y se descargará una PROFORMA de reserva. El contrato definitivo se imprime al entregar el disfraz al cliente desde el módulo Alquileres."
                : "Al confirmar se generará el N° de contrato definitivo, se descontará el disfraz del stock y se descargará el PDF del contrato."}
            </p>
          </div>
        )}

        <DialogFooter className="gap-2">
          {step > 1 && <Button variant="outline" onClick={() => setStep((step - 1) as Step)}>Atrás</Button>}
          {step === 2 && <Button onClick={() => setStep(3)} disabled={!canStep3}>Siguiente</Button>}
          {step === 3 && <Button onClick={() => setStep(4)} disabled={!canConfirm}>Siguiente</Button>}
          {step === 4 && (
            <Button onClick={handleConfirm} disabled={createAlquiler.isPending}>
              {createAlquiler.isPending
                ? "Generando…"
                : disfraz?.requiere_traslado
                  ? "Generar reserva y proforma"
                  : "Generar contrato y PDF"}
            </Button>

          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
