import { useEffect, useMemo, useState } from "react";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent,
  AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Separator } from "@/components/ui/separator";
import { AlertTriangle, CheckCircle2, Loader2, Package, Save, UserCheck, X } from "lucide-react";
import { toast } from "sonner";
import { useNavigate } from "react-router-dom";

import DisfrazPicker from "@/components/alquileres/DisfrazPicker";
import { useAuth } from "@/hooks/useAuth";
import { usePermissions } from "@/hooks/usePermissions";
import { useConvertirPrereserva, useGuardarPrereserva } from "@/hooks/useKommoPrereservas";
import {
  ETIQUETA_POR_RESOLVER, agregarSku, disfrazPorResolver, estadoEfectivo,
  faltantesPrereserva, hayDiscrepanciaEstado, labelEstado, mensajeErrorConversion,
  puedeConvertir, quitarSku, resumenConversion, skusDePrereserva, yaConvertida,
  etiquetaOrigenMatch, motivoMatchPendiente,
  type Prereserva, type PrereservaEditable,
} from "@/lib/prereservas";
import { fmtFechaCalendario } from "@/lib/fechas";

interface Props {
  prereserva: Prereserva | null;
  open: boolean;
  onClose: () => void;
}

/** ISO -> valor de <input type="datetime-local"> en hora local. */
function toLocalInput(iso: string | null): string {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`;
}
function fromLocalInput(v: string): string | null {
  if (!v) return null;
  const d = new Date(v);
  return Number.isNaN(d.getTime()) ? null : d.toISOString();
}

function Campo({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div className="space-y-0.5">
      <p className="text-[11px] uppercase tracking-wide text-muted-foreground">{label}</p>
      <p className="text-sm break-words">{value ?? "—"}</p>
    </div>
  );
}

export default function PrereservaDetailDialog({ prereserva, open, onClose }: Props) {
  const { profile } = useAuth();
  const { hasPermission } = usePermissions();
  const canWrite = hasPermission("alquileres", "write");
  const navigate = useNavigate();

  const guardar = useGuardarPrereserva();
  const convertir = useConvertirPrereserva();

  const [form, setForm] = useState<PrereservaEditable | null>(null);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [pickerOpen, setPickerOpen] = useState(false);

  useEffect(() => {
    if (!prereserva) { setForm(null); return; }
    setForm({
      nombre: prereserva.nombre,
      dni: prereserva.dni,
      telefono: prereserva.telefono,
      direccion: prereserva.direccion,
      fecha_recoge: prereserva.fecha_recoge,
      fecha_devuelve: prereserva.fecha_devuelve,
      sku_texto: prereserva.sku_texto,
      texto_disfraz_solicitado: prereserva.texto_disfraz_solicitado,
      total: prereserva.total,
      a_cuenta: prereserva.a_cuenta,
      medio_pago: prereserva.medio_pago,
      canal_origen: prereserva.canal_origen,
    });
    setConfirmOpen(false);
    setPickerOpen(false);
  }, [prereserva]);

  const draft = useMemo(
    () => (prereserva && form ? ({ ...prereserva, ...form } as Prereserva) : null),
    [prereserva, form],
  );

  const faltantes = useMemo(() => (draft ? faltantesPrereserva(draft) : []), [draft]);
  const convertible = puedeConvertir(draft, canWrite);
  const convertida = yaConvertida(prereserva);
  const soloLectura = !canWrite || convertida;

  if (!prereserva || !form || !draft) return null;

  const set = <K extends keyof PrereservaEditable>(k: K, v: PrereservaEditable[K]) =>
    setForm((f) => (f ? { ...f, [k]: v } : f));

  const onGuardar = async () => {
    try {
      await guardar.mutateAsync({ id: prereserva.id, cambios: form, userId: profile?.id ?? null });
      toast.success("Prereserva actualizada");
    } catch (e: any) {
      toast.error(e?.message ?? "No se pudo guardar la prereserva");
    }
  };

  const onConvertir = async () => {
    setConfirmOpen(false);
    try {
      const r = await convertir.mutateAsync(prereserva.id);
      toast.success(
        `Contrato N° ${r.numero_contrato} creado · ${r.cantidad_disfraces} disfraz(es)`,
        {
          action: {
            label: "Ver alquiler",
            onClick: () => navigate(`/alquileres?search=${encodeURIComponent(r.numero_contrato)}`),
          },
        },
      );
      onClose();
    } catch (e) {
      toast.error(mensajeErrorConversion(e));
    }
  };

  const resumen = resumenConversion(draft);
  const skus = skusDePrereserva(form.sku_texto);

  return (
    <>
      <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
        <DialogContent className="max-w-3xl max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 flex-wrap">
              Prereserva Kommo
              <Badge variant="outline">{labelEstado(prereserva.estado)}</Badge>
              {convertida && prereserva.alquiler_numero_contrato && (
                <Badge variant="outline" className="font-mono">
                  N° {prereserva.alquiler_numero_contrato}
                </Badge>
              )}
            </DialogTitle>
          </DialogHeader>

          {hayDiscrepanciaEstado(draft) && (
            <div
              data-testid="aviso-discrepancia"
              className="flex items-start gap-2 rounded-md border border-warning/40 bg-warning/10 p-3 text-xs text-warning"
            >
              <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />
              <span>
                El estado guardado ({labelEstado(prereserva.estado)}) no coincide con la validación
                actual ({labelEstado(estadoEfectivo(draft))}). Trátala como “requiere revisión”.
              </span>
            </div>
          )}

          {/* A. ORIGEN KOMMO */}
          <section className="space-y-2">
            <h3 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Origen Kommo</h3>
            <div className="grid gap-3 sm:grid-cols-4">
              <Campo label="Lead" value={<span className="font-mono">{prereserva.kommo_lead_id}</span>} />
              <Campo label="Contacto" value={prereserva.kommo_contact_id ?? "—"} />
              <Campo label="Canal" value={prereserva.canal_origen ?? "—"} />
              <Campo label="Recibida" value={fmtFechaCalendario(prereserva.created_at)} />
            </div>
          </section>

          <Separator />

          {/* B. CLIENTE */}
          <section className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Cliente</h3>
              {prereserva.cliente_id ? (
                <Badge variant="outline" className="bg-success/10 text-success border-success/20">
                  <UserCheck className="h-3 w-3 mr-1" /> Cliente identificado
                  {etiquetaOrigenMatch(prereserva.cliente_match_origen) ? ` · ${etiquetaOrigenMatch(prereserva.cliente_match_origen)}` : ""}
                </Badge>
              ) : (
                <Badge variant="outline" className="text-muted-foreground">Cliente sin resolver</Badge>
              )}
            </div>
            {!prereserva.cliente_id && motivoMatchPendiente((prereserva as any).payload) && (
              <p className="text-xs text-warning">{motivoMatchPendiente((prereserva as any).payload)}</p>
            )}
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1">
                <Label htmlFor="pre-nombre">Nombre</Label>
                <Input id="pre-nombre" value={form.nombre ?? ""} disabled={soloLectura}
                  onChange={(e) => set("nombre", e.target.value.toUpperCase())} />
              </div>
              <div className="space-y-1">
                <Label htmlFor="pre-dni">DNI / CE / RUC</Label>
                <Input id="pre-dni" value={form.dni ?? ""} disabled={soloLectura}
                  onChange={(e) => set("dni", e.target.value.toUpperCase())} />
              </div>
              <div className="space-y-1">
                <Label htmlFor="pre-telefono">Teléfono</Label>
                <Input id="pre-telefono" value={form.telefono ?? ""} disabled={soloLectura}
                  onChange={(e) => set("telefono", e.target.value)} />
              </div>
              <div className="space-y-1">
                <Label htmlFor="pre-direccion">Dirección</Label>
                <Input id="pre-direccion" value={form.direccion ?? ""} disabled={soloLectura}
                  onChange={(e) => set("direccion", e.target.value.toUpperCase())} />
              </div>
            </div>
            <p className="text-[11px] text-muted-foreground">
              El cliente definitivo se resuelve o se crea durante la conversión, nunca desde esta pantalla.
            </p>
          </section>

          <Separator />

          {/* C. RESERVA */}
          <section className="space-y-3">
            <h3 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Reserva</h3>

            <div className="rounded-md border p-3 space-y-2">
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <p className="text-xs text-muted-foreground">
                  Solicitado: {form.texto_disfraz_solicitado || "—"}
                </p>
                {disfrazPorResolver(draft) ? (
                  <Badge variant="outline" className="bg-warning/10 text-warning border-warning/20">
                    {ETIQUETA_POR_RESOLVER}
                  </Badge>
                ) : (
                  <Badge variant="outline" className="bg-success/10 text-success border-success/20">
                    <CheckCircle2 className="h-3 w-3 mr-1" /> SKU asignado
                  </Badge>
                )}
              </div>

              <div className="flex flex-wrap gap-2">
                {skus.map((s) => (
                  <Badge key={s} variant="secondary" className="font-mono">
                    {s}
                    {!soloLectura && (
                      <button
                        type="button"
                        aria-label={`Quitar ${s}`}
                        className="ml-1"
                        onClick={() => set("sku_texto", quitarSku(form.sku_texto, s))}
                      >
                        <X className="h-3 w-3" />
                      </button>
                    )}
                  </Badge>
                ))}
                {skus.length === 0 && <span className="text-xs text-muted-foreground">Sin SKU asignado.</span>}
              </div>

              {!soloLectura && (
                <>
                  <Button type="button" variant="outline" size="sm" onClick={() => setPickerOpen((v) => !v)}>
                    <Package className="h-4 w-4 mr-1" />
                    {pickerOpen ? "Cerrar buscador" : "Seleccionar disfraz del inventario"}
                  </Button>
                  {pickerOpen && (
                    <div className="pt-2">
                      <DisfrazPicker
                        almacenOperativoId={(profile as any)?.almacen_operativo_id ?? null}
                        onSelect={(d) => {
                          set("sku_texto", agregarSku(form.sku_texto, d.sku));
                          setPickerOpen(false);
                          toast.success(`Disfraz ${d.sku} añadido a la prereserva`);
                        }}
                      />
                    </div>
                  )}
                </>
              )}
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1">
                <Label htmlFor="pre-recoge">Fecha de recojo</Label>
                <Input id="pre-recoge" type="datetime-local" disabled={soloLectura}
                  value={toLocalInput(form.fecha_recoge)}
                  onChange={(e) => set("fecha_recoge", fromLocalInput(e.target.value))} />
              </div>
              <div className="space-y-1">
                <Label htmlFor="pre-devuelve">Fecha de devolución</Label>
                <Input id="pre-devuelve" type="datetime-local" disabled={soloLectura}
                  value={toLocalInput(form.fecha_devuelve)}
                  onChange={(e) => set("fecha_devuelve", fromLocalInput(e.target.value))} />
              </div>
              <div className="space-y-1">
                <Label htmlFor="pre-total">Total (S/)</Label>
                <Input id="pre-total" type="number" step="0.01" disabled={soloLectura}
                  value={form.total ?? ""}
                  onChange={(e) => set("total", e.target.value === "" ? null : Number(e.target.value))} />
              </div>
              <div className="space-y-1">
                <Label htmlFor="pre-acuenta">A cuenta (S/)</Label>
                <Input id="pre-acuenta" type="number" step="0.01" disabled={soloLectura}
                  value={form.a_cuenta ?? ""}
                  onChange={(e) => set("a_cuenta", e.target.value === "" ? null : Number(e.target.value))} />
              </div>
              <div className="space-y-1">
                <Label htmlFor="pre-medio">Medio de pago</Label>
                <Input id="pre-medio" value={form.medio_pago ?? ""} disabled={soloLectura}
                  onChange={(e) => set("medio_pago", e.target.value.toUpperCase())} />
              </div>
              <div className="space-y-1">
                <Label htmlFor="pre-canal">Canal de origen</Label>
                <Input id="pre-canal" value={form.canal_origen ?? ""} disabled={soloLectura}
                  onChange={(e) => set("canal_origen", e.target.value.toUpperCase())} />
              </div>
              <div className="space-y-1 sm:col-span-2">
                <Label htmlFor="pre-texto">Texto del disfraz solicitado</Label>
                <Input id="pre-texto" value={form.texto_disfraz_solicitado ?? ""} disabled={soloLectura}
                  onChange={(e) => set("texto_disfraz_solicitado", e.target.value)} />
              </div>
            </div>
          </section>

          <Separator />

          {/* D. CONTROL */}
          <section className="space-y-2">
            <h3 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Control</h3>
            <div className="grid gap-3 sm:grid-cols-3">
              <Campo label="Estado" value={labelEstado(prereserva.estado)} />
              <Campo label="Revisado por" value={prereserva.revisado_por ? "Registrado" : "—"} />
              <Campo label="Revisado el" value={prereserva.revisado_at ? fmtFechaCalendario(prereserva.revisado_at) : "—"} />
            </div>
            {prereserva.ultimo_error && (
              <p className="text-xs text-destructive break-words">Último error: {prereserva.ultimo_error}</p>
            )}
            <div data-testid="faltantes" className="text-xs">
              {faltantes.length === 0 ? (
                <span className="text-success">Sin faltantes: lista para convertir.</span>
              ) : (
                <div className="space-y-1">
                  <p className="text-warning font-medium">Faltantes ({faltantes.length}):</p>
                  <ul className="list-disc pl-5 text-muted-foreground">
                    {faltantes.map((f) => <li key={f.campo + f.label}>{f.label}</li>)}
                  </ul>
                </div>
              )}
            </div>
          </section>

          <DialogFooter className="gap-2">
            <Button variant="outline" onClick={onClose}>Cerrar</Button>
            {!soloLectura && (
              <Button onClick={onGuardar} disabled={guardar.isPending}>
                {guardar.isPending ? <Loader2 className="h-4 w-4 mr-1 animate-spin" /> : <Save className="h-4 w-4 mr-1" />}
                Guardar cambios
              </Button>
            )}
            {canWrite && !convertida && (
              <Button
                onClick={() => setConfirmOpen(true)}
                disabled={!convertible || convertir.isPending}
                title={convertible ? undefined : "Completa los datos faltantes para convertir"}
              >
                {convertir.isPending && <Loader2 className="h-4 w-4 mr-1 animate-spin" />}
                Convertir a alquiler
              </Button>
            )}
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <AlertDialog open={confirmOpen} onOpenChange={setConfirmOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Confirmar conversión a alquiler</AlertDialogTitle>
            <AlertDialogDescription asChild>
              <div className="space-y-1 text-sm">
                <p><b>Cliente:</b> {resumen.cliente} · {resumen.documento}</p>
                <p><b>Disfraces:</b> {resumen.skus.join(", ") || "—"}</p>
                <p><b>Recoge:</b> {fmtFechaCalendario(resumen.fechaRecoge)} · <b>Devuelve:</b> {fmtFechaCalendario(resumen.fechaDevuelve)}</p>
                <p><b>Total:</b> S/ {resumen.total.toFixed(2)} · <b>Adelanto:</b> S/ {resumen.aCuenta.toFixed(2)}</p>
                <p><b>Lead Kommo:</b> {resumen.leadId ?? "—"}</p>
                <p className="text-xs text-muted-foreground">
                  Se creará únicamente la reserva. No se firma, no se genera PDF y no se envía nada a Kommo.
                </p>
              </div>
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancelar</AlertDialogCancel>
            <AlertDialogAction onClick={onConvertir}>Convertir</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
