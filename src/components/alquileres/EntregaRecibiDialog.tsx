import { useEffect, useMemo, useRef, useState } from "react";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { FileSignature, Truck, AlertTriangle, Eraser } from "lucide-react";
import { toast } from "sonner";
import SignaturePad, { type SignaturePadHandle } from "./SignaturePad";
import { useFirmarRecibi, type Alquiler, GARANTIA_TIPOS, type GarantiaTipo } from "@/hooks/useAlquileres";
import { generarContratoPDFByNumero } from "./ContractPDF";
import { dispararEnvioKommo } from "@/lib/kommoContrato";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { contarElegiblesRecibi, esElegibleRecibi } from "@/lib/recibi";
import { useAuth } from "@/hooks/useAuth";
import { readScopedDraft, saveScopedDraft, clearScopedDraft } from "@/hooks/useAlquilerDraft";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { useAlquilerPagos } from "@/hooks/useAlquilerPagos";
import { totalPagado as totalPagadoPagos, saldo as saldoPagos, money as moneyPago } from "@/lib/pagos";
import RegistrarPagoDialog from "./RegistrarPagoDialog";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent,
  AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { formatDistanceToNow } from "date-fns";
import { es } from "date-fns/locale";


interface Props {
  alquiler: Alquiler | null;
  open: boolean;
  onClose: () => void;
}

type RecogeMode = "titular" | "otro";


const DOC_TIPOS = ["DNI", "CE", "PASAPORTE", "BREVETE"] as const;
const RELACIONES = ["FAMILIAR", "AMIGO", "MENSAJERO", "PAREJA", "OTRO"] as const;

const GARANTIA_LABEL: Record<string, string> = {
  dni: "DNI",
  brevete: "BREVETE",
  pasaporte: "PASAPORTE",
  efectivo: "EFECTIVO",
  otro: "OTRO",
};

export default function EntregaRecibiDialog({ alquiler, open, onClose }: Props) {
  const padRef = useRef<SignaturePadHandle>(null);
  const firmar = useFirmarRecibi();
  const { profile } = useAuth();
  const userId = (profile as any)?.id ?? null;

  const [recogeMode, setRecogeMode] = useState<RecogeMode>("titular");
  const [recogeNombre, setRecogeNombre] = useState("");
  const [recogeDocTipo, setRecogeDocTipo] = useState<string>("DNI");
  const [recogeDocNumero, setRecogeDocNumero] = useState("");
  const [recogeRelacion, setRecogeRelacion] = useState<string>("FAMILIAR");

  // Garantía recibida (capturada al RECIBÍ)
  const [garantiaTipos, setGarantiaTipos] = useState<GarantiaTipo[]>([]);
  const [garantiaDoc, setGarantiaDoc] = useState("");
  const [garantiaMonto, setGarantiaMonto] = useState("");

  const hasDocumento = garantiaTipos.some((t) => t !== "efectivo");
  const hasEfectivo = garantiaTipos.includes("efectivo" as GarantiaTipo);
  const docTipoLabel = garantiaTipos.find((t) => t !== "efectivo");
  const esEfectivoSolo = hasEfectivo && !hasDocumento;

  // Override: la garantía la deja una persona DISTINTA al titular del contrato y de quien recoge
  const [garantiaOtraPersona, setGarantiaOtraPersona] = useState(false);
  const [terceroNombre, setTerceroNombre] = useState("");
  const [terceroDocTipo, setTerceroDocTipo] = useState<string>("DNI");
  const [terceroDocNumero, setTerceroDocNumero] = useState("");
  const [terceroRelacion, setTerceroRelacion] = useState("");


  const [firmaEmpty, setFirmaEmpty] = useState(true);

  const traslado = (alquiler as any)?.traslado ?? null;
  const trasladoBloquea = useMemo(() => {
    if (!alquiler?.requiere_traslado) return false;
    return traslado?.estado !== "recepcionado";
  }, [alquiler, traslado]);

  // Elegibilidad efectiva del contrato (misma regla que useFirmarRecibi)
  const { data: hermanos, isLoading: hermanosLoading } = useQuery({
    queryKey: ["alquiler-hermanos", alquiler?.numero_contrato],
    enabled: open && !!alquiler?.numero_contrato,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("alquileres")
        .select("id, firma_recibi, estado, requiere_traslado, disfraces(sku, nombre, talla), traslados!traslados_alquiler_id_fkey(estado)")
        .eq("numero_contrato", alquiler!.numero_contrato);
      if (error) throw error;
      return (data ?? []) as any[];
    },
    // Nunca servir un conteo de entregables cacheado de una apertura anterior.
    staleTime: 0,
    gcTime: 0,
    refetchOnMount: "always",
  });


  const elegibles = useMemo(
    () => contarElegiblesRecibi((hermanos ?? []) as any[], trasladoBloquea),
    [hermanos, trasladoBloquea]
  );
  const sinElegibles = !hermanosLoading && !!hermanos && elegibles === 0;
  /** El formulario de firma sólo se muestra si el contrato tiene entregables confirmados. */
  const formListo = !hermanosLoading && elegibles > 0;



  const reset = () => {
    padRef.current?.clear();
    setRecogeMode("titular");
    setRecogeNombre("");
    setRecogeDocTipo("DNI");
    setRecogeDocNumero("");
    setRecogeRelacion("FAMILIAR");
    setGarantiaTipos([]);
    setGarantiaDoc("");
    setGarantiaMonto("");
    setGarantiaOtraPersona(false);
    setTerceroNombre("");
    setTerceroDocTipo("DNI");
    setTerceroDocNumero("");
    setTerceroRelacion("");
    setFirmaEmpty(true);
  };

  // Precarga si el alquiler ya tiene datos (re-firma o ya capturados previamente)
  useEffect(() => {
    if (!open || !alquiler) return;
    const tipos = ((alquiler.garantia_tipo ?? "")
      .split(/[,;\/]/)
      .map((s) => s.trim().toLowerCase())
      .filter((s) => (GARANTIA_TIPOS as readonly string[]).includes(s))
      .slice(0, 2)) as GarantiaTipo[];
    setGarantiaTipos(tipos);
    setGarantiaDoc(alquiler.garantia_doc ?? "");
    setGarantiaMonto(alquiler.garantia != null ? String(alquiler.garantia) : "");
    if (alquiler.garantia_titular_nombre) {
      setGarantiaOtraPersona(true);
      setTerceroNombre(alquiler.garantia_titular_nombre ?? "");
      setTerceroDocTipo(alquiler.garantia_titular_doc_tipo ?? "DNI");
      setTerceroDocNumero(alquiler.garantia_titular_doc_numero ?? "");
      setTerceroRelacion(alquiler.garantia_titular_relacion ?? "");
    }
  }, [open, alquiler]);

  // ---- Borrador de la entrega (por contrato). Nunca guarda la firma. ----
  const scope = alquiler?.numero_contrato ? `recibi_${alquiler.numero_contrato}` : null;
  const [draftMeta, setDraftMeta] = useState<{ savedAt: string | null; hasPending: boolean }>({ savedAt: null, hasPending: false });
  const [confirmCloseOpen, setConfirmCloseOpen] = useState(false);
  const [pagoOpen, setPagoOpen] = useState(false);
  const { data: pagosRecibi = [] } = useAlquilerPagos(alquiler?.numero_contrato ?? null);
  const pagadoRecibi = totalPagadoPagos(pagosRecibi);
  const saldoRecibi = saldoPagos(Number(alquiler?.total ?? 0), pagosRecibi);

  type RecibiDraft = {
    recogeMode: RecogeMode; recogeNombre: string; recogeDocTipo: string; recogeDocNumero: string; recogeRelacion: string;
    garantiaTipos: GarantiaTipo[]; garantiaDoc: string; garantiaMonto: string;
    garantiaOtraPersona: boolean; terceroNombre: string; terceroDocTipo: string; terceroDocNumero: string; terceroRelacion: string;
  };

  const snapshot = (): RecibiDraft => ({
    recogeMode, recogeNombre, recogeDocTipo, recogeDocNumero, recogeRelacion,
    garantiaTipos, garantiaDoc, garantiaMonto,
    garantiaOtraPersona, terceroNombre, terceroDocTipo, terceroDocNumero, terceroRelacion,
  });

  // Lee el borrador pendiente ANTES de que el auto-guardado lo sobrescriba.
  useEffect(() => {
    if (!open || !scope) return;
    const d = readScopedDraft<RecibiDraft>(scope, userId);
    setDraftMeta({ savedAt: d?.savedAt ?? null, hasPending: !!d });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, scope, userId]);

  const flushDraft = () => {
    if (!open || !scope) return;
    const savedAt = saveScopedDraft(scope, userId, snapshot());
    setDraftMeta((m) => ({ ...m, savedAt }));
  };

  useEffect(() => {
    if (!open || !scope) return;
    const t = setTimeout(() => flushDraft(), 250);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, scope, userId, recogeMode, recogeNombre, recogeDocTipo, recogeDocNumero, recogeRelacion,
      garantiaTipos, garantiaDoc, garantiaMonto, garantiaOtraPersona, terceroNombre, terceroDocTipo,
      terceroDocNumero, terceroRelacion]);

  useEffect(() => {
    if (!open || !scope) return;
    const flush = () => flushDraft();
    const onVis = () => { if (document.visibilityState === "hidden") flush(); };
    window.addEventListener("beforeunload", flush);
    window.addEventListener("pagehide", flush);
    document.addEventListener("visibilitychange", onVis);
    return () => {
      window.removeEventListener("beforeunload", flush);
      window.removeEventListener("pagehide", flush);
      document.removeEventListener("visibilitychange", onVis);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, scope, userId, recogeMode, recogeNombre, recogeDocTipo, recogeDocNumero, recogeRelacion,
      garantiaTipos, garantiaDoc, garantiaMonto, garantiaOtraPersona, terceroNombre, terceroDocTipo,
      terceroDocNumero, terceroRelacion]);

  const continuarBorrador = () => {
    if (!scope) return;
    const d = readScopedDraft<RecibiDraft>(scope, userId);
    if (!d) { setDraftMeta({ savedAt: null, hasPending: false }); return; }
    const v = d.data;
    setRecogeMode(v.recogeMode ?? "titular");
    setRecogeNombre(v.recogeNombre ?? "");
    setRecogeDocTipo(v.recogeDocTipo ?? "DNI");
    setRecogeDocNumero(v.recogeDocNumero ?? "");
    setRecogeRelacion(v.recogeRelacion ?? "FAMILIAR");
    setGarantiaTipos(Array.isArray(v.garantiaTipos) ? v.garantiaTipos : []);
    setGarantiaDoc(v.garantiaDoc ?? "");
    setGarantiaMonto(v.garantiaMonto ?? "");
    setGarantiaOtraPersona(!!v.garantiaOtraPersona);
    setTerceroNombre(v.terceroNombre ?? "");
    setTerceroDocTipo(v.terceroDocTipo ?? "DNI");
    setTerceroDocNumero(v.terceroDocNumero ?? "");
    setTerceroRelacion(v.terceroRelacion ?? "");
    setDraftMeta({ savedAt: d.savedAt, hasPending: false });
  };

  const descartarBorrador = () => {
    if (scope) clearScopedDraft(scope, userId);
    setDraftMeta({ savedAt: null, hasPending: false });
  };

  const handleClose = () => { reset(); onClose(); };

  const requestClose = () => {
    if (firmar.isPending) return;
    setConfirmCloseOpen(true);
  };

  const handleOutsideClick = (event: Event) => {
    event.preventDefault();
    const target = event.target;
    if (!(target instanceof Element) || !target.closest("[data-dialog-overlay]")) return;
    if (pagoOpen || confirmCloseOpen) return;
    requestClose();
  };

  const guardarYSalir = () => { flushDraft(); setConfirmCloseOpen(false); handleClose(); };
  const descartarYSalir = () => {
    if (scope) clearScopedDraft(scope, userId);
    setDraftMeta({ savedAt: null, hasPending: false });
    setConfirmCloseOpen(false);
    handleClose();
  };

  // Handler del toggle de garantía con misma regla que el wizard original
  const handleGarantiaTiposChange = (vals: string[]) => {
    let arr = (vals as GarantiaTipo[]).filter((v) => (GARANTIA_TIPOS as readonly string[]).includes(v));
    if (arr.length > 2) {
      toast.warning("Máximo 2 garantías permitidas");
      arr = arr.slice(-2);
    }
    const docTypes = arr.filter((t) => t !== "efectivo");
    if (docTypes.length > 1) {
      toast.warning("Sólo un tipo de documento. Combina con Efectivo si dejó ambos.");
      const efectivo = arr.includes("efectivo" as GarantiaTipo) ? ["efectivo" as GarantiaTipo] : [];
      arr = [docTypes[docTypes.length - 1], ...efectivo];
    }
    setGarantiaTipos(arr);
    const newDocType = arr.find((t) => t !== "efectivo");
    // Auto-prellena el N° doc según contexto, sólo si no se ha activado "otra persona distinta"
    if (newDocType && !garantiaOtraPersona) {
      if (recogeMode === "otro" && recogeDocNumero.trim()) {
        setGarantiaDoc(recogeDocNumero.trim().toUpperCase());
      } else if (newDocType === "dni" && !garantiaDoc && alquiler?.contratos?.cliente_dni_snapshot) {
        setGarantiaDoc(String(alquiler.contratos.cliente_dni_snapshot).toUpperCase());
      }
    }
    if (!newDocType) setGarantiaDoc("");
    if (!arr.includes("efectivo" as GarantiaTipo)) setGarantiaMonto("");
  };

  const handleSubmit = async () => {
    if (!alquiler) return;
    // Nota: si el alquiler abierto está bloqueado por traslado pero hay hermanos firmables,
    // la mutación grupal igual firmará los entregables y avisará por los bloqueados.

    // Defensa contra estado obsoleto: si ya no queda nada elegible, no se firma.
    if (sinElegibles) {
      toast.error("Este contrato ya no tiene disfraces pendientes de entrega");
      return;
    }

    if (padRef.current?.isEmpty()) {
      toast.error("Falta la firma RECIBÍ");
      return;
    }

    if (recogeMode === "otro") {
      if (!recogeNombre.trim()) { toast.error("Falta el nombre de quien recoge"); return; }
      if (!recogeDocNumero.trim()) { toast.error("Falta el N° de documento"); return; }
    }
    // Validaciones de garantía
    if (garantiaTipos.length === 0) {
      toast.error("Selecciona al menos un tipo de garantía (documento o efectivo)");
      return;
    }
    if (hasDocumento && !garantiaDoc.trim()) {
      toast.error("Falta el N° del documento de garantía");
      return;
    }
    if (hasEfectivo && !Number(garantiaMonto)) {
      toast.error("Falta el monto en efectivo de la garantía");
      return;
    }
    if (!esEfectivoSolo && garantiaOtraPersona) {
      if (!terceroNombre.trim()) { toast.error("Falta el nombre del titular de la garantía"); return; }
      if (!terceroDocNumero.trim()) { toast.error("Falta el N° de documento del titular de la garantía"); return; }
    }

    const firma = padRef.current!.toDataURL();

    // Resolve recoge_* fields
    const recoge =
      recogeMode === "titular"
        ? { nombre: null, doc_tipo: null, doc_numero: null, relacion: "TITULAR" }
        : {
          nombre: recogeNombre.trim(),
          doc_tipo: recogeDocTipo,
          doc_numero: recogeDocNumero.trim(),
          relacion: recogeRelacion,
        };

    // Resolve garantia_titular_* por inferencia desde el contexto
    let gtNombre: string | null = null;
    let gtRelacion: string | null = null;
    let gtDocTipo: string | null = null;
    let gtDocNumero: string | null = null;
    let docFinal = garantiaDoc.trim() || null;

    if (!esEfectivoSolo) {
      if (garantiaOtraPersona) {
        // Override explícito: tercero distinto al titular y a quien recoge
        gtNombre = terceroNombre.trim();
        gtRelacion = terceroRelacion.trim() || "TERCERO";
        gtDocTipo = terceroDocTipo;
        gtDocNumero = terceroDocNumero.trim().toUpperCase();
        docFinal = gtDocNumero;
      } else if (recogeMode === "otro") {
        // La deja quien recoge (que ya no es el titular del contrato)
        gtNombre = recogeNombre.trim();
        gtRelacion = "QUIEN_RECOGE";
        gtDocTipo = recogeDocTipo;
        gtDocNumero = recogeDocNumero.trim().toUpperCase();
        docFinal = gtDocNumero;
      }
      // recogeMode === "titular" y sin override → la deja el titular del contrato, gt* = null
    }


    const updated = await firmar.mutateAsync({
      id: alquiler.id,
      firma_recibi: firma,
      recoge_nombre: recoge.nombre,
      recoge_doc_tipo: recoge.doc_tipo,
      recoge_doc_numero: recoge.doc_numero,
      recoge_relacion: recoge.relacion,
      garantia_titular_nombre: gtNombre,
      garantia_titular_relacion: gtRelacion,
      garantia_titular_doc_tipo: gtDocTipo,
      garantia_titular_doc_numero: gtDocNumero,
      garantia_tipo: garantiaTipos.join(",") || null,
      garantia_doc: docFinal,
      garantia: Number(garantiaMonto) || null,
      forzar_traslado_pendiente: trasladoBloquea,
    });

    // Re-print contract with both signatures (incluye todos los disfraces del contrato)
    generarContratoPDFByNumero(updated.numero_contrato);
    // Segundo envío del mismo contrato: momento RECIBÍ (un solo PDF grupal)
    dispararEnvioKommo(updated.numero_contrato, "RECIBI");
    if (scope) clearScopedDraft(scope, userId);
    setDraftMeta({ savedAt: null, hasPending: false });
    handleClose();
  };

  if (!alquiler) return null;

  const titular = alquiler.contratos?.cliente_nombre_snapshot ?? "—";
  const titularDni = alquiler.contratos?.cliente_dni_snapshot ?? null;

  return (
    <Dialog open={open} onOpenChange={(v) => { if (!v) handleClose(); }}>
      <DialogContent
        className="max-w-2xl max-h-[92vh] overflow-y-auto"
        onPointerDownOutside={handleOutsideClick}
      >
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <FileSignature className="h-5 w-5 text-primary" />
            Entrega del disfraz — Firma RECIBÍ
          </DialogTitle>
        </DialogHeader>

        <div className="space-y-4 text-sm">
          <div className="rounded-md border p-3 bg-muted/30 space-y-1">
            <p className="text-xs uppercase text-muted-foreground tracking-wide">Contrato N° {alquiler.numero_contrato}</p>
            <p><b>Titular:</b> {titular} {titularDni ? `· DNI ${titularDni}` : ""}</p>
            <p>
              <b>Total:</b> {moneyPago(Number(alquiler.total ?? 0))} · <b>Pagado:</b> {moneyPago(pagadoRecibi)} ·{" "}
              <b>Saldo:</b> {moneyPago(saldoRecibi)}
            </p>
          </div>

          {saldoRecibi > 0 && (
            <Alert variant="destructive">
              <AlertTriangle className="h-4 w-4" />
              <AlertDescription className="flex items-center justify-between gap-2 flex-wrap">
                <span className="text-sm">
                  Este contrato tiene un saldo pendiente de <b>{moneyPago(saldoRecibi)}</b>. Cóbralo antes de entregar.
                </span>
                <Button type="button" size="sm" variant="outline" onClick={() => setPagoOpen(true)}>
                  Registrar pago
                </Button>
              </AlertDescription>
            </Alert>
          )}


          {draftMeta.hasPending && draftMeta.savedAt && (
            <Alert>
              <FileSignature className="h-4 w-4" />
              <AlertDescription className="flex items-center justify-between gap-2 flex-wrap">
                <span className="text-sm">
                  Hay datos de entrega guardados{" "}
                  <b>{formatDistanceToNow(new Date(draftMeta.savedAt), { addSuffix: true, locale: es })}</b>.
                  ¿Continuar donde lo dejaste?
                </span>
                <span className="flex gap-2">
                  <Button size="sm" variant="outline" onClick={descartarBorrador}>Empezar de nuevo</Button>
                  <Button size="sm" onClick={continuarBorrador}>Continuar borrador</Button>
                </span>
              </AlertDescription>
            </Alert>
          )}

          {hermanosLoading ? (
            <div className="rounded-md border border-dashed p-6 text-center text-xs text-muted-foreground">
              Verificando los disfraces entregables de este contrato…
            </div>
          ) : (
            <ContractSiblings rows={hermanos ?? []} forzarTraslado={trasladoBloquea} />
          )}

          {sinElegibles && (
            <div className="rounded-md border border-destructive bg-destructive/10 p-3 text-destructive text-xs flex items-start gap-2">
              <AlertTriangle className="h-4 w-4 mt-0.5 shrink-0" />
              <span>
                Este contrato ya no tiene disfraces pendientes de entrega: ya fueron entregados o el
                contrato está en un estado que no admite la firma RECIBÍ. No se puede registrar la entrega.
                Si el cliente volverá a llevarse el disfraz, genera un contrato nuevo.
              </span>
            </div>
          )}

          {formListo && (
          <>

          {trasladoBloquea && (
            <div className="rounded-md border border-warning bg-warning/10 p-3 text-warning text-xs flex items-start gap-2">
              <Truck className="h-4 w-4 mt-0.5" />
              <span>El disfraz aún figura en traslado interno (estado: {traslado?.estado ?? "—"}). Puedes registrar la entrega si ya está físicamente en el almacén: quedará constancia en las notas internas del contrato.</span>
            </div>
          )}

          {/* ¿Quién recoge? */}
          <section className="space-y-2">
            <Label className="text-xs uppercase tracking-wide text-muted-foreground">¿Quién recoge?</Label>

            <div className="flex flex-wrap gap-2">
              <Button type="button" size="sm" variant={recogeMode === "titular" ? "default" : "outline"} onClick={() => setRecogeMode("titular")}>
                Mismo titular
              </Button>
              <Button type="button" size="sm" variant={recogeMode === "otro" ? "default" : "outline"} onClick={() => setRecogeMode("otro")}>
                Otra persona
              </Button>
            </div>
            {recogeMode === "otro" && (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-2 pt-1">
                <div className="md:col-span-2">
                  <Label className="text-xs">Nombre completo</Label>
                  <Input value={recogeNombre} onChange={(e) => setRecogeNombre(e.target.value.toUpperCase())} placeholder="NOMBRES Y APELLIDOS" />
                </div>
                <div>
                  <Label className="text-xs">Tipo doc.</Label>
                  <Select value={recogeDocTipo} onValueChange={setRecogeDocTipo}>
                    <SelectTrigger><SelectValue /></SelectTrigger>
                    <SelectContent>
                      {DOC_TIPOS.map((d) => <SelectItem key={d} value={d}>{d}</SelectItem>)}
                    </SelectContent>
                  </Select>
                </div>
                <div>
                  <Label className="text-xs">N° documento</Label>
                  <Input value={recogeDocNumero} onChange={(e) => setRecogeDocNumero(e.target.value)} />
                </div>
                <div className="md:col-span-2">
                  <Label className="text-xs">Relación con el titular</Label>
                  <Select value={recogeRelacion} onValueChange={setRecogeRelacion}>
                    <SelectTrigger><SelectValue /></SelectTrigger>
                    <SelectContent>
                      {RELACIONES.map((r) => <SelectItem key={r} value={r}>{r}</SelectItem>)}
                    </SelectContent>
                  </Select>
                </div>
              </div>
            )}
          </section>

          {/* Garantía recibida (capturada al RECIBÍ) */}
          <section className="space-y-2 rounded-md border bg-muted/20 p-3">
            <Label className="text-xs uppercase tracking-wide text-muted-foreground">
              Garantía recibida <span className="text-[10px] font-normal">(máx. 2 — ej: documento + efectivo)</span>
            </Label>
            <ToggleGroup
              type="multiple"
              value={garantiaTipos}
              onValueChange={handleGarantiaTiposChange}
              className="justify-start flex-wrap"
            >
              {GARANTIA_TIPOS.map((t) => (
                <ToggleGroupItem key={t} value={t} aria-label={GARANTIA_LABEL[t]} className="px-3">
                  {GARANTIA_LABEL[t]}
                </ToggleGroupItem>
              ))}
            </ToggleGroup>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-1">
              <div>
                <Label className="text-xs">
                  N° documento {hasDocumento && docTipoLabel ? `(${GARANTIA_LABEL[docTipoLabel]})` : ""}
                </Label>
                <Input
                  value={garantiaDoc}
                  disabled={!hasDocumento}
                  onChange={(e) => setGarantiaDoc(e.target.value.toUpperCase())}
                  placeholder={
                    docTipoLabel === "dni" ? "Ej: 12345678"
                    : docTipoLabel === "brevete" ? "Ej: Q12345678"
                    : docTipoLabel === "pasaporte" ? "Ej: 123456789"
                    : docTipoLabel === "otro" ? "Detalle del documento"
                    : "—"
                  }
                />
              </div>
              <div>
                <Label className="text-xs">Monto efectivo S/ {hasEfectivo ? "*" : "(N/A)"}</Label>
                <Input
                  type="number"
                  step="0.01"
                  min="0"
                  value={garantiaMonto}
                  disabled={!hasEfectivo}
                  onChange={(e) => setGarantiaMonto(e.target.value)}
                  placeholder="0.00"
                />
              </div>
            </div>
          </section>

          {/* Override: la garantía la deja una persona distinta */}
          {!esEfectivoSolo && hasDocumento && (
            <section className="space-y-2">
              <label className="flex items-center gap-2 text-xs cursor-pointer select-none">
                <input
                  type="checkbox"
                  className="h-3.5 w-3.5 accent-primary"
                  checked={garantiaOtraPersona}
                  onChange={(e) => {
                    const v = e.target.checked;
                    setGarantiaOtraPersona(v);
                    if (v) {
                      // Limpia el N° auto-prellenado para forzar el dato del tercero
                      setGarantiaDoc("");
                    } else {
                      // Re-prellena desde el contexto (recoge o titular)
                      const docType = garantiaTipos.find((t) => t !== "efectivo");
                      if (docType) {
                        if (recogeMode === "otro" && recogeDocNumero.trim()) {
                          setGarantiaDoc(recogeDocNumero.trim().toUpperCase());
                        } else if (docType === "dni" && alquiler?.contratos?.cliente_dni_snapshot) {
                          setGarantiaDoc(String(alquiler.contratos.cliente_dni_snapshot).toUpperCase());
                        } else {
                          setGarantiaDoc("");
                        }
                      }
                      setTerceroNombre("");
                      setTerceroDocNumero("");
                      setTerceroRelacion("");
                    }
                  }}
                />
                <span className="text-muted-foreground">
                  ¿La garantía es de <b>otra persona distinta</b> (ni el titular ni quien recoge)?
                </span>
              </label>

              {garantiaOtraPersona && (
                <div className="rounded-md border border-warning/40 bg-warning/5 p-3 grid grid-cols-1 md:grid-cols-2 gap-2">
                  <div className="md:col-span-2">
                    <Label className="text-xs">Nombre del titular de la garantía *</Label>
                    <Input value={terceroNombre} onChange={(e) => setTerceroNombre(e.target.value.toUpperCase())} placeholder="NOMBRES Y APELLIDOS" />
                  </div>
                  <div>
                    <Label className="text-xs">Tipo doc. *</Label>
                    <Select value={terceroDocTipo} onValueChange={setTerceroDocTipo}>
                      <SelectTrigger><SelectValue /></SelectTrigger>
                      <SelectContent>
                        {DOC_TIPOS.map((d) => <SelectItem key={d} value={d}>{d}</SelectItem>)}
                      </SelectContent>
                    </Select>
                  </div>
                  <div>
                    <Label className="text-xs">N° documento *</Label>
                    <Input value={terceroDocNumero} onChange={(e) => setTerceroDocNumero(e.target.value.toUpperCase())} placeholder="N° del tercero" />
                  </div>
                  <div className="md:col-span-2">
                    <Label className="text-xs">Relación con el cliente</Label>
                    <Input value={terceroRelacion} onChange={(e) => setTerceroRelacion(e.target.value.toUpperCase())} placeholder="P.EJ. PADRE, AMIGO, MENSAJERO" />
                  </div>
                  <p className="md:col-span-2 text-[11px] text-warning flex items-start gap-1">
                    <AlertTriangle className="h-3 w-3 mt-0.5 shrink-0" />
                    Este N° de documento reemplazará al de arriba en el contrato impreso.
                  </p>
                </div>
              )}
            </section>
          )}



          {/* Firma */}
          <section className="space-y-2">
            <div className="flex items-center justify-between">
              <Label className="text-xs uppercase tracking-wide text-muted-foreground">Firma RECIBÍ</Label>
              <Button type="button" variant="ghost" size="sm" onClick={() => padRef.current?.clear()}>
                <Eraser className="h-3.5 w-3.5 mr-1" /> Limpiar
              </Button>
            </div>
            <SignaturePad ref={padRef} height={220} onChange={(empty) => setFirmaEmpty(empty)} />
          </section>
          </>
          )}
        </div>

        <DialogFooter className="gap-2 sm:justify-between">
          {draftMeta.savedAt ? (
            <span className="text-[11px] text-muted-foreground">
              ✓ Avance guardado {formatDistanceToNow(new Date(draftMeta.savedAt), { addSuffix: true, locale: es })}
            </span>
          ) : <span />}
          <Button variant="ghost" onClick={handleClose}>{formListo ? "Cancelar" : "Cerrar"}</Button>
          {formListo && (
            <Button onClick={handleSubmit} disabled={firmar.isPending || firmaEmpty}>
              <FileSignature className="h-4 w-4 mr-2" />
              {firmar.isPending ? "Registrando…" : "Confirmar entrega e imprimir"}
            </Button>
          )}
        </DialogFooter>


      </DialogContent>

      <AlertDialog open={confirmCloseOpen} onOpenChange={setConfirmCloseOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>¿Cerrar la entrega sin registrarla?</AlertDialogTitle>
            <AlertDialogDescription>
              El contrato quedará como «Pendiente RECIBÍ» hasta que se firme la entrega. Puedes retomarla
              con el botón «Entregar» del listado de alquileres. La firma deberá volver a hacerse.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter className="gap-2">
            <AlertDialogCancel>Seguir editando</AlertDialogCancel>
            <AlertDialogAction className="bg-transparent text-foreground border border-input hover:bg-accent hover:text-accent-foreground" onClick={descartarYSalir}>
              Descartar avance
            </AlertDialogAction>
            <AlertDialogAction onClick={guardarYSalir}>Guardar y salir</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {alquiler && (
        <RegistrarPagoDialog
          open={pagoOpen}
          onClose={() => setPagoOpen(false)}
          numeroContrato={alquiler.numero_contrato}
          saldoPendiente={saldoRecibi}
          medioPagoSugerido={alquiler.medio_pago}
        />
      )}
    </Dialog>
  );
}

function ContractSiblings({ rows, forzarTraslado }: { rows: any[]; forzarTraslado: boolean }) {
  if (!rows || rows.length === 0) return null;

  const firmables = rows.filter((r: any) => esElegibleRecibi(r, forzarTraslado));
  const pendientesPorTraslado = rows.filter(
    (r: any) => esElegibleRecibi(r, true) && !esElegibleRecibi(r, false)
  ).length;
  const bloqueados = forzarTraslado ? 0 : pendientesPorTraslado;

  return (
    <div className="rounded-md border p-3 space-y-2">
      <div className="flex items-center justify-between">
        <p className="text-xs uppercase tracking-wide text-muted-foreground">
          Disfraces del contrato ({rows.length})
        </p>
        <p className={`text-xs font-medium ${firmables.length === 0 ? "text-destructive" : "text-primary"}`}>
          Una firma cubre los {firmables.length} disfraz{firmables.length === 1 ? "" : "es"} entregables
        </p>
      </div>
      <ul className="space-y-1 text-xs">
        {rows.map((r: any) => {
          const t = Array.isArray(r.traslados) ? r.traslados[0] : r.traslados;
          const trasladoPend = r.requiere_traslado && t?.estado !== "recepcionado";
          const yaFirmado = !!r.firma_recibi;
          const elegible = esElegibleRecibi(r, forzarTraslado);
          return (
            <li key={r.id} className="flex items-center justify-between gap-2 border-b last:border-0 pb-1 last:pb-0">
              <span className="truncate">
                <span className="font-mono">{r.disfraces?.sku}</span> — {r.disfraces?.nombre}
                {r.disfraces?.talla ? ` · T ${r.disfraces.talla}` : ""}
              </span>
              {yaFirmado ? (
                <span className="text-success text-[10px] uppercase">Entregado</span>
              ) : elegible ? (
                <span className="text-primary text-[10px] uppercase">Se firma ahora</span>
              ) : trasladoPend ? (
                <span className="text-warning text-[10px] uppercase">En traslado</span>
              ) : (
                <span className="text-muted-foreground text-[10px] uppercase">{r.estado}</span>
              )}
            </li>
          );
        })}
      </ul>
      {bloqueados > 0 && (
        <p className="text-[11px] text-warning">
          {bloqueados} disfraz(es) quedarán pendientes hasta que se recepcione su traslado.
        </p>
      )}
    </div>
  );

}
