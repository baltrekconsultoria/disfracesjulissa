import { useState, useMemo, useEffect, useRef } from "react";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";

import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { AlertTriangle, FileText, Lock, Plus, Trash2, Package } from "lucide-react";
import DisfrazPicker from "./DisfrazPicker";
import ClientePicker from "./ClientePicker";
import { useCreateAlquilerGrupo, useGenerarContrato, GARANTIA_TIPOS, type GarantiaTipo, type Alquiler } from "@/hooks/useAlquileres";
import { useAuth } from "@/hooks/useAuth";
import { useUbicaciones } from "@/hooks/useUbicaciones";
import { useParametroNumero } from "@/hooks/useParametros";
import { supabase } from "@/integrations/supabase/client";
import { generarContratoPDFFromAlquileres, generarContratoPDFFromAlquiler } from "./ContractPDF";
import FirmaClienteDialog from "./FirmaClienteDialog";
import type { Cliente } from "@/hooks/useClientes";
import { toast } from "sonner";
import {
  readAlquilerDraft, saveAlquilerDraft, clearAlquilerDraft,
  validateDraftAgainstServer,
} from "@/hooks/useAlquilerDraft";
import { formatDistanceToNow } from "date-fns";
import { es } from "date-fns/locale";

interface Props {
  open: boolean;
  onClose: () => void;
  /** When provided, the wizard runs in "finalize" mode: precharges all fields,
   *  locks the disfraz selection and seals the contract via useGenerarContrato. */
  alquiler?: Alquiler | null;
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
  precio_alquiler: number | null;
}

const toInputDate = (d?: string | null) => (d ? new Date(d).toISOString().slice(0, 10) : "");

export default function AlquilerWizard({ open, onClose, alquiler }: Props) {
  const { profile } = useAuth();
  const { data: ubicaciones = [] } = useUbicaciones();
  const { valor: bufferDias } = useParametroNumero("traslado_buffer_dias", 1);
  const createGrupo = useCreateAlquilerGrupo();
  const generarContrato = useGenerarContrato();

  const isFinalize = !!alquiler;

  const [step, setStep] = useState<Step>(1);
  /** Multi-disfraz: lista de disfraces seleccionados (en modo finalize siempre tiene 1). */
  const [disfraces, setDisfraces] = useState<DisfrazSel[]>([]);
  const [cliente, setCliente] = useState<Cliente | null>(null);
  const [firmaDialogOpen, setFirmaDialogOpen] = useState(false);
  const [firmaLoading, setFirmaLoading] = useState(false);
  const [form, setForm] = useState({
    detalles: "",
    fecha_recoge: "",
    fecha_devuelve: "",
    total: "",
    a_cuenta: "",
    medio_pago: "",
    garantia_tipos: [] as GarantiaTipo[],
    garantia_doc: "",
    garantia_monto: "",
    garantia_es_tercero: false,
    garantia_titular_nombre: "",
    garantia_titular_doc_tipo: "DNI",
    garantia_titular_doc_numero: "",
    garantia_titular_relacion: "",
    notas: "",
  });

  const [draftMeta, setDraftMeta] = useState<{ savedAt: string | null; hasPending: boolean }>({ savedAt: null, hasPending: false });
  const [totalEditadoManual, setTotalEditadoManual] = useState(false);

  // Compatibilidad: primer disfraz (en finalize es el único).
  const disfraz = disfraces[0] ?? null;
  const anyRequiereTraslado = disfraces.some((d) => d.requiere_traslado);

  const MEDIOS_PAGO = ["TRANSFERENCIA", "VISA", "YAPE", "PLIN", "EFECTIVO"] as const;


  const GARANTIA_LABEL: Record<string, string> = {
    dni: "DNI",
    brevete: "BREVETE",
    pasaporte: "PASAPORTE",
    efectivo: "EFECTIVO",
    otro: "OTRO",
  };
  const garantiaTipoCsv = form.garantia_tipos.join(",");
  const garantiaTipoLabels = form.garantia_tipos.map((t) => GARANTIA_LABEL[t] ?? t.toUpperCase()).join(" + ");
  const garantiaDocInputRef = useRef<HTMLInputElement>(null);
  const garantiaMontoInputRef = useRef<HTMLInputElement>(null);
  const hasDocumento = form.garantia_tipos.some((t) => t !== "efectivo");
  const hasEfectivo = form.garantia_tipos.includes("efectivo" as GarantiaTipo);
  const docTipoLabel = form.garantia_tipos.find((t) => t !== "efectivo");
  const garantiaMonto = Number(form.garantia_monto) || 0;


  const almacenOperativoId = (profile as any)?.almacen_operativo_id ?? null;
  const almacenOperativo = useMemo(
    () => ubicaciones.find((u) => u.id === almacenOperativoId) ?? null,
    [ubicaciones, almacenOperativoId]
  );

  // Preload state when running in finalize mode
  useEffect(() => {
    if (!open || !alquiler) return;
    const d = alquiler.disfraces;
    setDisfraces([{
      id: alquiler.disfraz_id,
      sku: d?.sku ?? "",
      nombre: d?.nombre ?? "",
      talla: d?.talla ?? null,
      ubicacion_id: d?.ubicacion_id ?? null,
      almacen_id: alquiler.almacen_origen_id ?? null,
      almacen_nombre: null,
      requiere_traslado: alquiler.requiere_traslado,
      precio_alquiler: d?.precio_alquiler ?? null,
    }]);
    setCliente({
      id: alquiler.cliente_id,
      nombre: alquiler.clientes?.nombre ?? "",
      dni: alquiler.clientes?.dni ?? null,
      telefono: alquiler.clientes?.telefono ?? null,
      direccion: alquiler.clientes?.direccion ?? null,
      email: null,
      notas: null,
      activo: true,
      created_at: "",
      updated_at: "",
    });

    const aTitNombre = (alquiler as any).garantia_titular_nombre ?? "";
    const aTitRel = (alquiler as any).garantia_titular_relacion ?? "";
    const aTitDocTipo = (alquiler as any).garantia_titular_doc_tipo ?? "DNI";
    const aTitDocNum = (alquiler as any).garantia_titular_doc_numero ?? "";
    const esTercero = !!aTitNombre && aTitRel.toUpperCase() !== "TITULAR";

    setForm({
      detalles: alquiler.detalles ?? "",
      fecha_recoge: toInputDate(alquiler.fecha_recoge),
      fecha_devuelve: toInputDate(alquiler.fecha_devuelve),
      total: alquiler.total?.toString() ?? (alquiler.disfraces?.precio_alquiler != null ? String(alquiler.disfraces.precio_alquiler) : ""),
      a_cuenta: alquiler.a_cuenta?.toString() ?? "",
      medio_pago: (alquiler as any).medio_pago ?? "",
      garantia_tipos: ((alquiler.garantia_tipo ?? "")
        .split(/[,;\/]/)
        .map((s) => s.trim().toLowerCase())
        .filter((s) => GARANTIA_TIPOS.includes(s as any))
        .slice(0, 2)) as GarantiaTipo[],

      garantia_doc: alquiler.garantia_doc ?? "",
      garantia_monto: alquiler.garantia != null ? String(alquiler.garantia) : "",
      garantia_es_tercero: esTercero,
      garantia_titular_nombre: esTercero ? aTitNombre : "",
      garantia_titular_doc_tipo: aTitDocTipo || "DNI",
      garantia_titular_doc_numero: esTercero ? aTitDocNum : "",
      garantia_titular_relacion: esTercero ? aTitRel : "",
      notas: alquiler.notas ?? "",
    });
    setStep(2); // skip disfraz picker
  }, [open, alquiler]);

  const minFechaRecoge = useMemo(() => {
    const d = new Date();
    if (!isFinalize && anyRequiereTraslado) d.setDate(d.getDate() + bufferDias);
    return d.toISOString().slice(0, 10);
  }, [anyRequiereTraslado, bufferDias, isFinalize]);

  const reset = () => {
    setStep(1);
    setDisfraces([]);
    setCliente(null);
    setForm({
      detalles: "", fecha_recoge: "", fecha_devuelve: "",
      total: "", a_cuenta: "", medio_pago: "", garantia_tipos: [], garantia_doc: "", garantia_monto: "",
      garantia_es_tercero: false, garantia_titular_nombre: "", garantia_titular_doc_tipo: "DNI",
      garantia_titular_doc_numero: "", garantia_titular_relacion: "",
      notas: "",
    });
    setTotalEditadoManual(false);
  };

  // Auto-suma de "total" en base a precio_alquiler de los disfraces seleccionados,
  // mientras el usuario no haya editado el total manualmente.
  useEffect(() => {
    if (isFinalize || totalEditadoManual) return;
    if (disfraces.length === 0) {
      setForm((f) => (f.total === "" ? f : { ...f, total: "" }));
      return;
    }
    const suma = disfraces.reduce((acc, d) => acc + (d.precio_alquiler ?? 0), 0);
    const nuevo = suma > 0 ? String(suma) : "";
    setForm((f) => (f.total === nuevo ? f : { ...f, total: nuevo }));
  }, [disfraces, isFinalize, totalEditadoManual]);

  const userId = (profile as any)?.id ?? null;

  // Hydrate draft on open (creation mode only) + validate against server
  useEffect(() => {
    if (!open || isFinalize) return;
    const draft = readAlquilerDraft(userId);
    if (!draft) {
      setDraftMeta({ savedAt: null, hasPending: false });
      return;
    }
    setDraftMeta({ savedAt: draft.savedAt, hasPending: true });
    // Validate in background
    void validateDraftAgainstServer(draft, userId).then((result) => {
      if (result.ok !== false) return;
      if (result.reason === "already_contracted_by_me") {
        toast.info(
          `Borrador descartado: ya generaste el contrato N° ${result.numero_contrato ?? "—"} para ese disfraz.`
        );
        clearAlquilerDraft(userId);
        setDraftMeta({ savedAt: null, hasPending: false });
        reset();
      } else if (result.reason === "taken_by_other") {
        toast.warning(`Otro usuario tomó el disfraz ${result.sku ?? ""}. Se descartó tu borrador.`);
        clearAlquilerDraft(userId);
        setDraftMeta({ savedAt: null, hasPending: false });
        reset();
      } else if (result.reason === "not_available") {
        toast.warning(
          `El disfraz del borrador ya no está disponible (estado: ${result.estado ?? "—"}). Cámbialo o descártalo.`
        );
      }
    });
  }, [open, isFinalize, userId]);

  // Auto-save draft on changes (creation mode only)
  useEffect(() => {
    if (!open || isFinalize) return;
    const hasSomething = disfraces.length > 0 || !!cliente || Object.values(form).some((v) =>
      Array.isArray(v) ? v.length > 0 : !!v
    );
    if (!hasSomething) return;
    const t = setTimeout(() => {
      saveAlquilerDraft(userId, { step, disfraces, cliente, form });
      setDraftMeta((m) => ({ ...m, savedAt: new Date().toISOString() }));
    }, 250);
    return () => clearTimeout(t);
  }, [open, isFinalize, step, disfraces, cliente, form, userId]);

  // Flush on tab close / hide
  useEffect(() => {
    if (!open || isFinalize) return;
    const flush = () => {
      const hasSomething = disfraces.length > 0 || !!cliente || Object.values(form).some((v) =>
        Array.isArray(v) ? v.length > 0 : !!v
      );
      if (hasSomething) saveAlquilerDraft(userId, { step, disfraces, cliente, form });
    };
    const onVis = () => { if (document.visibilityState === "hidden") flush(); };
    window.addEventListener("beforeunload", flush);
    document.addEventListener("visibilitychange", onVis);
    return () => {
      window.removeEventListener("beforeunload", flush);
      document.removeEventListener("visibilitychange", onVis);
    };
  }, [open, isFinalize, step, disfraces, cliente, form, userId]);

  const handleContinueDraft = () => {
    const draft = readAlquilerDraft(userId);
    if (!draft) { setDraftMeta({ savedAt: null, hasPending: false }); return; }
    if (draft.disfraces?.length) setDisfraces(draft.disfraces as DisfrazSel[]);
    else if (draft.disfraz) setDisfraces([draft.disfraz as DisfrazSel]);
    if (draft.cliente) setCliente(draft.cliente);
    if (draft.form) {
      setForm((f) => ({ ...f, ...draft.form }));
      // Si el draft trae total guardado, respetarlo y no recalcular auto.
      if (draft.form.total && draft.form.total !== "") setTotalEditadoManual(true);
    }
    if (draft.step) setStep(Math.min(4, Math.max(1, draft.step)) as Step);
    setDraftMeta({ savedAt: draft.savedAt, hasPending: false });
  };

  const handleDiscardDraft = () => {
    clearAlquilerDraft(userId);
    reset();
    setDraftMeta({ savedAt: null, hasPending: false });
  };

  const handleClose = () => {
    // En modo creación NO reseteamos: preservamos el draft para reanudar luego.
    if (isFinalize) reset();
    onClose();
  };

  const total = Number(form.total) || 0;
  const aCuenta = Number(form.a_cuenta) || 0;
  const resta = total - aCuenta;

  const canStep3 = !!disfraz && !!cliente;
  const canConfirm =
    canStep3 &&
    !!form.fecha_recoge &&
    !!form.fecha_devuelve &&
    !!form.medio_pago &&
    aCuenta <= total;

  if (!isFinalize && !almacenOperativoId) {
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

  const isEdit = isFinalize && !!alquiler?.contrato_generado_at;
  /** Siempre se requiere firma ACEPTADO al crear o sellar; sólo se omite en re-ediciones. */
  const requiresFirma = isFinalize ? !isEdit : true;

  // Si la garantía es de un tercero, validar campos y sobrescribir garantia_doc con su número
  const validarTercero = (): boolean => {
    if (!form.garantia_es_tercero) return true;
    if (!hasDocumento) {
      toast.error("Selecciona un tipo de documento de garantía (DNI/Brevete/Pasaporte/Otro)");
      return false;
    }
    if (!form.garantia_titular_nombre.trim()) {
      toast.error("Falta el nombre del titular del documento de garantía");
      return false;
    }
    if (!form.garantia_titular_doc_numero.trim()) {
      toast.error("Falta el N° del documento del titular de la garantía");
      return false;
    }
    return true;
  };

  const garantiaDocFinal = (form.garantia_es_tercero && form.garantia_titular_doc_numero.trim())
    ? form.garantia_titular_doc_numero.trim().toUpperCase()
    : (form.garantia_doc.trim() || null);

  const garantiaTerceroPayload = form.garantia_es_tercero
    ? {
        garantia_titular_nombre: form.garantia_titular_nombre.trim().toUpperCase(),
        garantia_titular_relacion: (form.garantia_titular_relacion.trim() || "TERCERO").toUpperCase(),
        garantia_titular_doc_tipo: form.garantia_titular_doc_tipo,
        garantia_titular_doc_numero: form.garantia_titular_doc_numero.trim().toUpperCase(),
      }
    : {
        garantia_titular_nombre: null,
        garantia_titular_relacion: null,
        garantia_titular_doc_tipo: null,
        garantia_titular_doc_numero: null,
      };

  const handleConfirmCreate = async (firmaDataUrl?: string | null) => {
    if (!disfraces.length || !cliente) return;
    if (aCuenta > total) { toast.error("A cuenta no puede ser mayor al total"); return; }
    if (!validarTercero()) return;

    const fechaRecogeIso = new Date(form.fecha_recoge).toISOString();
    const fechaDevuelveIso = new Date(form.fecha_devuelve).toISOString();

    const trasladoFechaLimite = new Date(
      new Date(fechaRecogeIso).getTime() - bufferDias * 24 * 3600 * 1000
    ).toISOString();

    const items = disfraces.map((d) => ({
      disfraz_id: d.id,
      almacen_origen_id: d.almacen_id,
      requiere_traslado: d.requiere_traslado,
      traslado: d.requiere_traslado
        ? { fecha_limite: trasladoFechaLimite, prioridad: "alta" as const }
        : undefined,
    }));

    try {
      const res = await createGrupo.mutateAsync({
        items,
        cliente_id: cliente.id,
        almacen_destino_id: almacenOperativoId,
        fecha_recoge: fechaRecogeIso,
        fecha_devuelve: fechaDevuelveIso,
        total: total || null,
        a_cuenta: aCuenta || null,
        garantia_tipo: garantiaTipoCsv || null,

        garantia: garantiaMonto || null,
        garantia_doc: garantiaDocFinal,
        ...garantiaTerceroPayload,
        medio_pago: form.medio_pago || null,
        detalles: form.detalles.toUpperCase() || null,
        notas: form.notas || null,
      });

      // Persistir firma ACEPTADO en TODAS las filas creadas (directas y con traslado)
      if (firmaDataUrl) {
        const { data: auth } = await supabase.auth.getUser();
        const allIds = res.rows.map((r) => r.id);
        if (allIds.length) {
          const nowIso = new Date().toISOString();
          await supabase
            .from("alquileres")
            .update({
              firma_cliente: firmaDataUrl,
              firma_cliente_at: nowIso,
              firma_cliente_by: auth.user?.id ?? null,
              contrato_generado_at: nowIso,
            } as any)
            .in("id", allIds);
        }
      }

      const clienteForPDF = {
        nombre: cliente.nombre,
        dni: cliente.dni,
        telefono: cliente.telefono,
        direccion: cliente.direccion,
      };

      // Un único Contrato (con firma ACEPTADO) para todas las filas, sean directas o con traslado.
      const pdfRows = res.rows.map((r) => {
        const d = disfraces.find((x) => x.id === r.disfraz_id)!;
        return {
          numero_contrato: res.numero_contrato,
          disfraz_id: d.id,
          fecha_recoge: fechaRecogeIso,
          fecha_devuelve: fechaDevuelveIso,
          total, a_cuenta: aCuenta,
          garantia: garantiaMonto || null,
          garantia_tipo: garantiaTipoCsv || null,

          garantia_doc: garantiaDocFinal,
          ...garantiaTerceroPayload,
          medio_pago: form.medio_pago || null,
          actividad: "",
          detalles: form.detalles,
          created_at: new Date().toISOString(),
          firma_cliente: firmaDataUrl ?? null,
          firma_cliente_at: firmaDataUrl ? new Date().toISOString() : null,
          disfraces: { sku: d.sku, nombre: d.nombre, talla: d.talla },
          clientes: clienteForPDF,
        };
      });
      const trasladoNotes = disfraces
        .filter((d) => d.requiere_traslado)
        .map((d) => `${d.sku} requiere traslado interno desde ${d.almacen_nombre ?? "—"} → ${almacenOperativo?.nombre ?? "—"} (límite ${new Date(trasladoFechaLimite).toLocaleDateString("es-PE")}). Disfraz se entrega al cliente al recoger.`)
        .join(" · ");
      generarContratoPDFFromAlquileres(pdfRows, { notas_traslado: trasladoNotes || null });

      clearAlquilerDraft(userId);
      reset();
      handleClose();
    } catch { /* toast handled in hook */ }
  };

  const handleConfirmFinalize = async (firmaDataUrl?: string | null) => {
    if (!alquiler || !cliente) return;
    if (aCuenta > total) { toast.error("A cuenta no puede ser mayor al total"); return; }
    if (!validarTercero()) return;
    try {
      const updated = await generarContrato.mutateAsync({
        id: alquiler.id,
        keep_timestamp: isEdit,
        cliente: {
          id: cliente.id,
          nombre: cliente.nombre,
          dni: cliente.dni,
          telefono: cliente.telefono,
          direccion: cliente.direccion,
        },
        fecha_recoge: new Date(form.fecha_recoge).toISOString(),
        fecha_devuelve: new Date(form.fecha_devuelve).toISOString(),
        total: total || null,
        a_cuenta: aCuenta || null,
        garantia_tipo: garantiaTipoCsv || null,
        garantia: garantiaMonto || null,
        garantia_doc: garantiaDocFinal,
        ...garantiaTerceroPayload,
        medio_pago: form.medio_pago || null,
        actividad: null,
        detalles: form.detalles.toUpperCase() || null,
        notas: form.notas || null,
        firma_cliente: firmaDataUrl ?? undefined,
      });
      generarContratoPDFFromAlquiler(updated);
      handleClose();
    } catch { /* toast handled in hook */ }
  };

  const handleConfirm = () => {
    if (requiresFirma) {
      setFirmaDialogOpen(true);
      return;
    }
    if (isFinalize) void handleConfirmFinalize();
    else void handleConfirmCreate();
  };

  const handleFirmaConfirm = async (dataUrl: string) => {
    setFirmaLoading(true);
    try {
      if (isFinalize) await handleConfirmFinalize(dataUrl);
      else await handleConfirmCreate(dataUrl);
      setFirmaDialogOpen(false);
    } finally {
      setFirmaLoading(false);
    }
  };

  const isPending = isFinalize ? generarContrato.isPending : createGrupo.isPending;

  const title = isEdit
    ? `Editar contrato — N° ${alquiler?.numero_contrato} (Paso ${step} de 4)`
    : isFinalize
      ? `Generar contrato definitivo — N° ${alquiler?.numero_contrato} (Paso ${step} de 4)`
      : `Nuevo contrato de alquiler — Paso ${step} de 4`;


  return (
    <Dialog open={open} onOpenChange={handleClose}>
      <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <FileText className="h-5 w-5 text-primary" />
            {title}
          </DialogTitle>
        </DialogHeader>

        <div className="flex gap-1 my-2">
          {[1, 2, 3, 4].map((n) => (
            <div key={n} className={`h-1 flex-1 rounded ${n <= step ? "bg-primary" : "bg-muted"}`} />
          ))}
        </div>

        {isFinalize && (
          <Alert>
            <Lock className="h-4 w-4" />
            <AlertDescription>
              {isEdit
                ? "Contrato ya generado. Edita los datos y reimprime el PDF actualizado."
                : "Reserva ya trasladada al almacén de entrega. Revisa y ajusta los datos antes de sellar el contrato definitivo."}
            </AlertDescription>
          </Alert>
        )}

        {!isFinalize && draftMeta.hasPending && draftMeta.savedAt && (
          <Alert>
            <FileText className="h-4 w-4" />
            <AlertDescription className="flex items-center justify-between gap-2 flex-wrap">
              <span className="text-sm">
                Hay un borrador guardado{" "}
                <b>
                  {formatDistanceToNow(new Date(draftMeta.savedAt), { addSuffix: true, locale: es })}
                </b>
                . ¿Continuar donde lo dejaste?
              </span>
              <span className="flex gap-2">
                <Button size="sm" variant="outline" onClick={handleDiscardDraft}>Empezar nuevo</Button>
                <Button size="sm" onClick={handleContinueDraft}>Continuar borrador</Button>
              </span>
            </AlertDescription>
          </Alert>
        )}




        {step === 1 && !isFinalize && (
          <div className="space-y-3">
            <p className="text-sm text-muted-foreground">
              Escanea o busca disfraces. Puedes agregar varios al mismo contrato. Tu almacén operativo es <b>{almacenOperativo?.nombre ?? "—"}</b>.
            </p>

            {disfraces.length > 0 && (
              <div className="rounded-md border bg-muted/30">
                <div className="flex items-center justify-between px-3 py-2 border-b">
                  <span className="text-sm font-medium flex items-center gap-2">
                    <Package className="h-4 w-4" />
                    {disfraces.length} disfraz{disfraces.length === 1 ? "" : "es"} en este contrato
                  </span>
                  <span className="text-sm text-muted-foreground">
                    Total ref: <b className="text-foreground">S/ {disfraces.reduce((a, d) => a + (d.precio_alquiler ?? 0), 0).toFixed(2)}</b>
                  </span>
                </div>
                <ul className="max-h-48 overflow-y-auto divide-y">
                  {disfraces.map((d) => (
                    <li key={d.id} className="flex items-center justify-between gap-2 px-3 py-2 text-sm">
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="font-mono text-xs text-muted-foreground">{d.sku}</span>
                          <span className="font-medium truncate">{d.nombre}</span>
                          {d.talla && <Badge variant="outline" className="text-xs">Talla {d.talla}</Badge>}
                          {d.requiere_traslado && (
                            <Badge variant="outline" className="border-warning text-warning text-xs">Traslado</Badge>
                          )}
                        </div>
                        {d.almacen_nombre && (
                          <p className="text-xs text-muted-foreground truncate">{d.almacen_nombre}</p>
                        )}
                      </div>
                      <span className="text-xs tabular-nums text-muted-foreground whitespace-nowrap">
                        {d.precio_alquiler != null ? `S/ ${d.precio_alquiler.toFixed(2)}` : "—"}
                      </span>
                      <Button
                        size="icon"
                        variant="ghost"
                        className="h-7 w-7 shrink-0"
                        onClick={() => setDisfraces((prev) => prev.filter((x) => x.id !== d.id))}
                        title="Quitar"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </Button>
                    </li>
                  ))}
                </ul>
              </div>
            )}

            <DisfrazPicker
              almacenOperativoId={almacenOperativoId}
              onSelect={(d) => {
                setDisfraces((prev) => {
                  if (prev.some((x) => x.id === d.id)) {
                    toast.warning(`Ya está en el contrato: ${d.sku}`);
                    return prev;
                  }
                  toast.success(`Agregado: ${d.sku} — ${d.nombre}`, { duration: 1500 });
                  return [...prev, d];
                });
              }}
            />

            <div className="flex items-center justify-between gap-2 pt-1">
              <p className="text-xs text-muted-foreground">
                {disfraces.length === 0
                  ? "Escanea o busca el primer disfraz para comenzar."
                  : "Sigue escaneando o presiona Continuar cuando termines."}
              </p>
              <Button
                onClick={() => setStep(2)}
                disabled={disfraces.length === 0}
              >
                Continuar con cliente →
              </Button>
            </div>
          </div>
        )}


        {step === 2 && (
          <div className="space-y-3">
            {disfraz && (
              <div className="rounded-md border bg-muted/30 p-3 text-sm">
                <p className="font-medium">{disfraz.nombre}</p>
                <p className="text-xs text-muted-foreground">
                  {disfraz.sku}{disfraz.talla ? ` · Talla ${disfraz.talla}` : ""}
                  {disfraz.almacen_nombre ? ` · ${disfraz.almacen_nombre}` : ""}
                </p>
                {isFinalize && (
                  <Badge variant="outline" className="mt-2">
                    <Lock className="h-3 w-3 mr-1" /> Disfraz bloqueado
                  </Badge>
                )}
                {!isFinalize && disfraz.requiere_traslado && (
                  <Badge variant="outline" className="border-warning text-warning mt-2">
                    Requiere traslado interno
                  </Badge>
                )}
              </div>
            )}
            {isFinalize && cliente ? (
              <div className="rounded-md border p-3 space-y-1 text-sm">
                <p className="text-xs uppercase tracking-wide text-muted-foreground mb-1">Cliente (editable abajo)</p>
                <p><b>{cliente.nombre}</b></p>
                <p className="text-muted-foreground">DNI {cliente.dni ?? "—"} · Tel {cliente.telefono ?? "—"}</p>
                <Button variant="outline" size="sm" className="mt-2" onClick={() => setStep(3)}>
                  Continuar
                </Button>
              </div>
            ) : (
              <ClientePicker onSelect={(c) => { setCliente(c); setStep(3); }} />
            )}
          </div>
        )}

        {step === 3 && (
          <div className="space-y-3">
            {!isFinalize && disfraz?.requiere_traslado && (
              <Alert>
                <AlertTriangle className="h-4 w-4" />
                <AlertDescription>
                  Este disfraz está en <b>{disfraz.almacen_nombre}</b>. Requiere traslado interno
                  de <b>{bufferDias === 1 ? "1 día (24 horas)" : `${bufferDias} día(s)`}</b>. La fecha mínima de recoge es <b>{new Date(minFechaRecoge).toLocaleDateString("es-PE")}</b>.
                </AlertDescription>
              </Alert>
            )}

            {isFinalize && cliente && (
              <div className="rounded-md border p-3 space-y-2">
                <p className="text-xs uppercase tracking-wide text-muted-foreground">Datos del cliente</p>
                <div className="grid gap-2 sm:grid-cols-2">
                  <div>
                    <Label>Nombre</Label>
                    <Input value={cliente.nombre} onChange={(e) => setCliente({ ...cliente, nombre: e.target.value.toUpperCase() })} />
                  </div>
                  <div>
                    <Label>DNI</Label>
                    <Input value={cliente.dni ?? ""} onChange={(e) => setCliente({ ...cliente, dni: e.target.value })} />
                  </div>
                  <div>
                    <Label>Teléfono</Label>
                    <Input value={cliente.telefono ?? ""} onChange={(e) => setCliente({ ...cliente, telefono: e.target.value })} />
                  </div>
                  <div>
                    <Label>Dirección</Label>
                    <Input value={cliente.direccion ?? ""} onChange={(e) => setCliente({ ...cliente, direccion: e.target.value.toUpperCase() })} />
                  </div>
                </div>
              </div>
            )}

            <div className="grid gap-3 sm:grid-cols-2">
              <div className="sm:col-span-2">
                <Label>Detalles del disfraz</Label>
                <Textarea rows={2} value={form.detalles} onChange={(e) => setForm({ ...form, detalles: e.target.value.toUpperCase() })} />
              </div>
              <div>
                <Label>Fecha de recoge *</Label>
                <Input type="date" min={isFinalize ? undefined : minFechaRecoge} value={form.fecha_recoge} onChange={(e) => setForm({ ...form, fecha_recoge: e.target.value })} />
              </div>
              <div>
                <Label>Fecha de devolución *</Label>
                <Input type="date" min={form.fecha_recoge || (isFinalize ? undefined : minFechaRecoge)} value={form.fecha_devuelve} onChange={(e) => setForm({ ...form, fecha_devuelve: e.target.value })} />
              </div>
              <div>
                <Label>Total (S/)</Label>
                <Input type="number" step="0.01" value={form.total} onChange={(e) => { setTotalEditadoManual(true); setForm({ ...form, total: e.target.value }); }} />
              </div>
              <div>
                <Label>A cuenta (S/)</Label>
                <Input type="number" step="0.01" value={form.a_cuenta} onChange={(e) => setForm({ ...form, a_cuenta: e.target.value })} />
              </div>
              <div className="sm:col-span-2">
                <Label>Medio de pago *</Label>
                <Select value={form.medio_pago} onValueChange={(v) => setForm({ ...form, medio_pago: v })}>
                  <SelectTrigger>
                    <SelectValue placeholder="Seleccionar medio de pago…" />
                  </SelectTrigger>
                  <SelectContent>
                    {MEDIOS_PAGO.map((m) => (
                      <SelectItem key={m} value={m}>{m}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="sm:col-span-2 rounded-md bg-muted/40 p-2 text-sm">
                Resta: <b>S/ {resta.toFixed(2)}</b>
              </div>
              <div className="sm:col-span-2 space-y-2">
                <Label>Garantía <span className="text-xs text-muted-foreground font-normal">(máx. 2 — ej: documento + efectivo)</span></Label>
                <ToggleGroup
                  type="multiple"
                  value={form.garantia_tipos}
                  onValueChange={(vals) => {
                    let arr = (vals as GarantiaTipo[]).filter((v) => GARANTIA_TIPOS.includes(v));
                    if (arr.length > 2) {
                      toast.warning("Máximo 2 garantías permitidas");
                      arr = arr.slice(-2);
                    }
                    // Solo un tipo documental (DNI/Brevete/Pasaporte/Otro) puede estar a la vez,
                    // ya que sólo se captura un N° de documento.
                    const docTypes = arr.filter((t) => t !== "efectivo");
                    if (docTypes.length > 1) {
                      toast.warning("Sólo un tipo de documento. Combina con Efectivo si dejó ambos.");
                      const efectivo = arr.includes("efectivo" as GarantiaTipo) ? ["efectivo" as GarantiaTipo] : [];
                      arr = [docTypes[docTypes.length - 1], ...efectivo];
                    }
                    setForm((f) => {
                      let nextDoc = f.garantia_doc;
                      const newDocType = arr.find((t) => t !== "efectivo");
                      // Prefill DNI cliente si recién marca DNI y no había nada
                      if (newDocType === "dni" && !f.garantia_doc && cliente?.dni) {
                        nextDoc = String(cliente.dni).toUpperCase();
                      }
                      // Si ya no hay tipo documental, limpiar N° doc
                      if (!newDocType) nextDoc = "";
                      let nextMonto = f.garantia_monto;
                      if (!arr.includes("efectivo" as GarantiaTipo)) nextMonto = "";
                      return { ...f, garantia_tipos: arr, garantia_doc: nextDoc, garantia_monto: nextMonto };
                    });
                    setTimeout(() => {
                      const hasNewDoc = arr.some((t) => t !== "efectivo");
                      if (hasNewDoc) garantiaDocInputRef.current?.focus();
                      else if (arr.includes("efectivo" as GarantiaTipo)) garantiaMontoInputRef.current?.focus();
                    }, 0);
                  }}
                  className="justify-start flex-wrap"
                >
                  {GARANTIA_TIPOS.map((t) => (
                    <ToggleGroupItem key={t} value={t} aria-label={GARANTIA_LABEL[t]} className="px-3">
                      {GARANTIA_LABEL[t]}
                    </ToggleGroupItem>
                  ))}
                </ToggleGroup>
              </div>
              <div>
                <Label>N° documento {hasDocumento && docTipoLabel ? `(${GARANTIA_LABEL[docTipoLabel]})` : ""}</Label>
                <Input
                  ref={garantiaDocInputRef}
                  value={form.garantia_doc}
                  disabled={!hasDocumento}
                  onChange={(e) => setForm({ ...form, garantia_doc: e.target.value.toUpperCase() })}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") {
                      e.preventDefault();
                      garantiaMontoInputRef.current?.focus();
                    }
                  }}
                  placeholder={
                    docTipoLabel === "dni" ? "Ej: 12345678"
                    : docTipoLabel === "brevete" ? "Ej: Q12345678"
                    : docTipoLabel === "pasaporte" ? "Ej: 123456789"
                    : docTipoLabel === "otro" ? "Detalle del documento"
                    : "—"
                  }
                />
                {hasDocumento && !form.garantia_doc && (
                  <p className="text-[11px] text-muted-foreground mt-1">Recomendado para imprimir contrato.</p>
                )}
              </div>
              <div>
                <Label>Monto efectivo S/ {hasEfectivo ? "*" : "(opcional)"}</Label>
                <Input
                  ref={garantiaMontoInputRef}
                  type="number"
                  step="0.01"
                  min="0"
                  value={form.garantia_monto}
                  disabled={!hasEfectivo}
                  onChange={(e) => setForm({ ...form, garantia_monto: e.target.value })}
                  placeholder="0.00"
                />
              </div>

              {/* ¿El documento de garantía es de otra persona? */}
              {hasDocumento && (
                <div className="sm:col-span-2 rounded-md border bg-muted/30 p-3 space-y-2">
                  <div className="flex items-center justify-between gap-2 flex-wrap">
                    <Label className="text-xs uppercase tracking-wide text-muted-foreground">
                      ¿El documento de garantía es de otra persona?
                    </Label>
                    <div className="flex gap-2">
                      <Button
                        type="button"
                        size="sm"
                        variant={!form.garantia_es_tercero ? "default" : "outline"}
                        onClick={() => setForm((f) => ({
                          ...f,
                          garantia_es_tercero: false,
                          garantia_titular_nombre: "",
                          garantia_titular_doc_numero: "",
                          garantia_titular_relacion: "",
                          // restaurar DNI del cliente si aplica
                          garantia_doc: docTipoLabel === "dni" && cliente?.dni ? String(cliente.dni).toUpperCase() : f.garantia_doc,
                        }))}
                      >
                        No, es del titular
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        variant={form.garantia_es_tercero ? "default" : "outline"}
                        onClick={() => setForm((f) => ({
                          ...f,
                          garantia_es_tercero: true,
                          garantia_titular_doc_tipo: docTipoLabel ? GARANTIA_LABEL[docTipoLabel] : "DNI",
                          // limpiar garantia_doc auto-rellenado con DNI del cliente para no confundir
                          garantia_doc: cliente?.dni && f.garantia_doc === String(cliente.dni).toUpperCase() ? "" : f.garantia_doc,
                        }))}
                      >
                        Sí, de otra persona
                      </Button>
                    </div>
                  </div>

                  {form.garantia_es_tercero && (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      <div className="sm:col-span-2">
                        <Label className="text-xs">Nombre completo del titular del documento *</Label>
                        <Input
                          value={form.garantia_titular_nombre}
                          onChange={(e) => setForm({ ...form, garantia_titular_nombre: e.target.value.toUpperCase() })}
                          placeholder="NOMBRES Y APELLIDOS"
                        />
                      </div>
                      <div>
                        <Label className="text-xs">Tipo de documento *</Label>
                        <Select
                          value={form.garantia_titular_doc_tipo}
                          onValueChange={(v) => setForm({ ...form, garantia_titular_doc_tipo: v })}
                        >
                          <SelectTrigger><SelectValue /></SelectTrigger>
                          <SelectContent>
                            {["DNI", "CE", "PASAPORTE", "BREVETE"].map((d) => (
                              <SelectItem key={d} value={d}>{d}</SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      </div>
                      <div>
                        <Label className="text-xs">N° de documento *</Label>
                        <Input
                          value={form.garantia_titular_doc_numero}
                          onChange={(e) => setForm({
                            ...f0 => f0,
                            ...form,
                            garantia_titular_doc_numero: e.target.value.toUpperCase(),
                            garantia_doc: e.target.value.toUpperCase(),
                          })}
                          placeholder="N° de documento del tercero"
                        />
                      </div>
                      <div className="sm:col-span-2">
                        <Label className="text-xs">Relación con el cliente (opcional)</Label>
                        <Input
                          value={form.garantia_titular_relacion}
                          onChange={(e) => setForm({ ...form, garantia_titular_relacion: e.target.value.toUpperCase() })}
                          placeholder="P. EJ. PADRE, AMIGO, MENSAJERO"
                        />
                      </div>
                      <p className="sm:col-span-2 text-[11px] text-warning flex items-center gap-1">
                        <AlertTriangle className="h-3 w-3" />
                        Se imprimirá en la sección RECIBÍ del contrato para identificar a quién devolver el documento.
                      </p>
                    </div>
                  )}
                </div>
              )}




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
              <p><b>Cliente:</b> {cliente.nombre}</p>
              <p><b>Garantía:</b> {garantiaTipoLabels || "—"}{form.garantia_doc ? ` · N° ${form.garantia_doc}` : ""}{garantiaMonto > 0 ? ` · S/ ${garantiaMonto.toFixed(2)}` : ""}</p>
              <p><b>Disfraz:</b> {disfraz.sku} — {disfraz.nombre}</p>
              <p><b>Recoge:</b> {form.fecha_recoge} · <b>Devuelve:</b> {form.fecha_devuelve}</p>
              <p><b>Total:</b> S/ {total.toFixed(2)} · <b>A cuenta:</b> S/ {aCuenta.toFixed(2)} · <b>Resta:</b> S/ {resta.toFixed(2)}</p>
              <p><b>Medio de pago:</b> {form.medio_pago || "—"}</p>
              {!isFinalize && disfraz.requiere_traslado && (
                <p className="text-warning"><b>⚠ Traslado interno</b> desde {disfraz.almacen_nombre} → {almacenOperativo?.nombre}</p>
              )}
            </div>
            <p className="text-xs text-muted-foreground">
              {isFinalize
                ? "Al confirmar se sellará el contrato definitivo, se actualizarán los datos del cliente y se descargará el PDF para que firme."
                : disfraz.requiere_traslado
                  ? "Al confirmar se generará el N° de reserva, se solicitará el traslado interno y se descargará una PROFORMA de reserva. El contrato definitivo se imprime al entregar el disfraz al cliente desde el módulo Alquileres."
                  : "Al confirmar se generará el N° de contrato definitivo, se descontará el disfraz del stock y se descargará el PDF del contrato."}
            </p>
          </div>
        )}

        <DialogFooter className="gap-2 sm:justify-between">
          {!isFinalize && draftMeta.savedAt ? (
            <span className="text-[11px] text-muted-foreground">
              ✓ Borrador guardado {formatDistanceToNow(new Date(draftMeta.savedAt), { addSuffix: true, locale: es })}
            </span>
          ) : <span />}
          <div className="flex gap-2">
          {step > (isFinalize ? 2 : 1) && (
            <Button variant="outline" onClick={() => setStep((step - 1) as Step)}>Atrás</Button>
          )}
          {step === 2 && isFinalize && <Button onClick={() => setStep(3)} disabled={!canStep3}>Siguiente</Button>}
          {step === 3 && <Button onClick={() => setStep(4)} disabled={!canConfirm}>Siguiente</Button>}
          {step === 4 && (
            <Button onClick={handleConfirm} disabled={isPending}>
              {isPending
                ? "Guardando…"
                : isEdit
                  ? "Guardar y reimprimir contrato"
                  : isFinalize
                    ? "Generar e imprimir contrato"
                    : disfraz?.requiere_traslado
                      ? "Generar reserva y proforma"
                      : "Generar contrato y PDF"}

            </Button>
          )}
          </div>
        </DialogFooter>
      </DialogContent>

      <FirmaClienteDialog
        open={firmaDialogOpen}
        onClose={() => !firmaLoading && setFirmaDialogOpen(false)}
        numeroContrato={alquiler?.numero_contrato}
        clienteNombre={cliente?.nombre}
        clienteDni={cliente?.dni ?? null}
        disfrazSku={disfraz?.sku}
        disfrazNombre={disfraz?.nombre}
        onConfirm={handleFirmaConfirm}
        loading={firmaLoading}
      />
    </Dialog>
  );
}
