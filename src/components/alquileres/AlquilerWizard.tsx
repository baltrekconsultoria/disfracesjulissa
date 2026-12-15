import { persistContactIdCas } from '../../../supabase/functions/_shared/contact-cas';
import { useState, useMemo, useEffect, useRef } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { bloqueoCrmPresencial, interpretarContactoPresencial, type ContactoPresencial } from "@/lib/kommoPresencial";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";

import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { AlertTriangle, FileText, Lock, Trash2, Package, Calendar, Wallet, User, Truck, ShieldCheck, UserCog, Link2 } from "lucide-react";
import { Checkbox } from "@/components/ui/checkbox";
import { CONSENT_DATOS_VERSION, type Cliente } from "@/hooks/useClientes";
import { usePiezas } from "@/hooks/useDisfraces";
import { EMPRESA } from "@/lib/constants";

import DisfrazPicker from "./DisfrazPicker";
import ClientePicker from "./ClientePicker";
import PromocionContratoPanel from "@/components/comercial/PromocionContratoPanel";
import { totalNeto, type PromocionSeleccionada } from "@/lib/comercial/contratoTransaccional";
import { useCreateAlquilerGrupo, useGenerarContrato, useFirmarRecibi, type Alquiler } from "@/hooks/useAlquileres";
import { useAuth } from "@/hooks/useAuth";
import { useUbicaciones } from "@/hooks/useUbicaciones";
import { useParametroNumero } from "@/hooks/useParametros";
import { supabase } from "@/integrations/supabase/client";
import { generarContratoPDFFromAlquileres, generarContratoPDFByNumero } from "./ContractPDF";
import { dispararEnvioKommo } from "@/lib/kommoContrato";
import {
  parseLeadIdParam, buscarContratosConLead,
  interpretarValidacionLead, origenInicialCliente, puedeContinuarPaso2, conflictoClienteLead,
  sugerenciasClienteDesdeLead, interpretarDeteccionLeads,
  type OrigenCliente, type VinculoLead, type DeteccionLead,
} from "@/lib/kommoLead";

import FirmaClienteDialog from "./FirmaClienteDialog";
import EntregaInmediataDialog, { type DatosRecibi } from "./EntregaInmediataDialog";
import ClienteEditDialog from "./ClienteEditDialog";
import { CONSENTIMIENTO_EN_CONTRATO_HABILITADO, registrarConsentimientoContrato, seOfreceAutorizacionComercial, type ConstanciaComercial } from "@/lib/comercial/consentimientoContrato";
import { motivosFichaIncompleta, normalizarDoc } from "@/lib/cliente";
import { fmtFechaCalendario, fechaCalendarioISO, hoyNegocioISO, sumarDiasCalendario } from "@/lib/fechas";

import { toast } from "sonner";
import {
  readAlquilerDraft, saveAlquilerDraft, clearAlquilerDraft,
  validateDraftAgainstServer,
  readScopedDraft, saveScopedDraft, clearScopedDraft,
} from "@/hooks/useAlquilerDraft";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent,
  AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { formatDistanceToNow } from "date-fns";
import { es } from "date-fns/locale";


interface Props {
  open: boolean;
  onClose: () => void;
  /** When provided, the wizard runs in "finalize" mode: precharges all fields,
   *  locks the disfraz selection and seals the contract via useGenerarContrato. */
  alquiler?: Alquiler | null;
  /**
   * Continuidad de atención en tienda: se invoca sólo si el operador marcó
   * "El cliente se lo lleva ahora" y el contrato ya quedó creado con firma ACEPTADO.
   * El padre abre el flujo EXISTENTE de Entrega/Firma RECIBÍ para ese contrato.
   * No crea estados de negocio nuevos: es puro encadenamiento de UI.
   */
  onEntregaInmediata?: (numeroContrato: string) => void;
  /** Lead YA EXISTENTE de Kommo recibido por URL (?lead_id=). Prellena el campo. */
  initialKommoLeadId?: number | null;
  /** Se invoca tras crear el contrato correctamente (para limpiar el query param). */
  onContratoCreado?: (numeroContrato: string) => void;
  /** Disfraz recién creado que debe agregarse al contrato al abrir. */
  initialDisfrazId?: string | null;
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

/** Prefill del input type="date": usa la fecha calendario tal cual, sin shift horario. */
const toInputDate = (d?: string | null) => fechaCalendarioISO(d);

export default function AlquilerWizard({ open, onClose, alquiler, onEntregaInmediata, initialKommoLeadId, onContratoCreado, initialDisfrazId }: Props) {
  const queryClient = useQueryClient();
  const { profile } = useAuth();
  const { data: ubicaciones = [] } = useUbicaciones();
  const { valor: bufferDias } = useParametroNumero("traslado_buffer_dias", 1);
  const createGrupo = useCreateAlquilerGrupo();
  const [promocion, setPromocion] = useState<PromocionSeleccionada | null>(null);
  const claveCreacion = useRef<string>(crypto.randomUUID());
  const generarContrato = useGenerarContrato();
  const firmarRecibi = useFirmarRecibi();

  const isFinalize = !!alquiler;

  const [step, setStep] = useState<Step>(1);
  /** Multi-disfraz: lista de disfraces seleccionados (en modo finalize siempre tiene 1). */
  const [disfraces, setDisfraces] = useState<DisfrazSel[]>([]);
  const [cliente, setCliente] = useState<Cliente | null>(null);
  const [firmaDialogOpen, setFirmaDialogOpen] = useState(false);
  const [firmaLoading, setFirmaLoading] = useState(false);
  const [editClienteOpen, setEditClienteOpen] = useState(false);
  const [identidadConfirmada, setIdentidadConfirmada] = useState(false);
  /** Ventana única (firma ACEPTADO + entrega RECIBÍ) cuando el cliente se lo lleva ahora. */
  const [entregaInmediataOpen, setEntregaInmediataOpen] = useState(false);
  /** Decisión de entrega del paso 4: sólo controla la continuidad de UI, no es estado de negocio. */
  const [entregaAhora, setEntregaAhora] = useState(true);

  // ---- Integración Kommo: vínculo con un lead YA EXISTENTE (opcional) ----
  const [kommoLeadInput, setKommoLeadInput] = useState("");
  const [leadDesdeUrl, setLeadDesdeUrl] = useState(false);
  const [leadDuplicado, setLeadDuplicado] = useState<{ leadId: number; contratos: string[] } | null>(null);
  const [leadDuplicadoAceptado, setLeadDuplicadoAceptado] = useState(false);
  const [leadChequeando, setLeadChequeando] = useState(false);

  const leadParse = parseLeadIdParam(kommoLeadInput);
  const kommoLeadId = leadParse.ok ? leadParse.leadId : null;
  const leadInputInvalido = !leadParse.ok && leadParse.reason === "invalid";

  // Prellenado desde ?lead_id= al abrir el wizard en modo creación.
  useEffect(() => {
    if (!open || isFinalize) return;
    if (initialKommoLeadId && Number.isSafeInteger(initialKommoLeadId) && initialKommoLeadId > 0) {
      setKommoLeadInput(String(initialKommoLeadId));
      setLeadDesdeUrl(true);
    }
  }, [open, isFinalize, initialKommoLeadId]);

  // ---- Origen del cliente (paso 2): local/presencial o Lead de Kommo ----
  const [origenCliente, setOrigenCliente] = useState<OrigenCliente>("local");
  const [vinculoLead, setVinculoLead] = useState<VinculoLead>({ estado: "idle" });

  useEffect(() => {
    if (!open || isFinalize) return;
    setOrigenCliente(origenInicialCliente(initialKommoLeadId));
  }, [open, isFinalize, initialKommoLeadId]);

  // Cualquier cambio del lead invalida la confirmación previa y la verificación.
  const verificationKey = `${open}:${cliente?.id}:${cliente?.dni}:${cliente?.telefono}:${cliente?.kommo_contact_id}:${kommoLeadInput}`;
  const verificationKeyRef = useRef(verificationKey);
  verificationKeyRef.current = verificationKey;
  const verificationAttemptRef = useRef(0);
  useEffect(() => {
    setLeadDuplicado(null);
    setLeadDuplicadoAceptado(false);
    setVinculoLead({ estado: "idle" });
  }, [kommoLeadInput]);

  /** Verificación SOLO LECTURA del lead en Kommo: no crea ni modifica nada. */
  const verificarLeadKommo = async () => {
    if (!kommoLeadId) {
      toast.error("Indica un Lead de Kommo válido (número entero positivo).");
      return;
    }
    const key = verificationKey;
    const attempt = ++verificationAttemptRef.current;
    setVinculoLead({ estado: "verificando" });
    try {
      const { data, error } = await supabase.functions.invoke("kommo-validate-lead", {
        body: { lead_id: kommoLeadId, contact_id: cliente?.kommo_contact_id, dni: cliente?.dni, telefono: cliente?.telefono },
      });
      if (verificationKeyRef.current !== key || verificationAttemptRef.current !== attempt) return;
      if (error) {
        setVinculoLead({ estado: "invalido", mensaje: "No se pudo verificar el Lead de Kommo. Intenta de nuevo." });
        return;
      }
      setVinculoLead(interpretarValidacionLead(data));
    } catch {
      if (verificationKeyRef.current !== key || verificationAttemptRef.current !== attempt) return;
      setVinculoLead({ estado: "invalido", mensaje: "No se pudo verificar el Lead de Kommo. Intenta de nuevo." });
    }
  };

  // ---- Detección automática del Lead abierto del contacto del cliente (solo lectura) ----
  const [deteccion, setDeteccion] = useState<DeteccionLead | null>(null);
  const [contactoCrm, setContactoCrm] = useState<ContactoPresencial | null>(null);
  const [crmCargando, setCrmCargando] = useState(false);
  const [crmReintento, setCrmReintento] = useState(0);
  const [autoVerificar, setAutoVerificar] = useState(false);
  const elegirLeadDetectado = (leadId: number) => {
    setOrigenCliente("kommo");
    setKommoLeadInput(String(leadId));
    setLeadDesdeUrl(false);
    setAutoVerificar(true);
  };
  useEffect(() => {
    if (!autoVerificar || !kommoLeadId) return;
    setAutoVerificar(false);
    void verificarLeadKommo();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [autoVerificar, kommoLeadId, cliente?.kommo_contact_id]);
  const clienteContactId = (cliente as any)?.kommo_contact_id ?? null;
  useEffect(() => {
    setDeteccion(null);
    setContactoCrm(null);
    setCrmCargando(false);
    if (!open || isFinalize || !cliente) return;
    const selected = cliente;
    let cancel = false;
    setCrmCargando(true);
    void (async () => {
      try {
        const { data, error } = await supabase.functions.invoke("kommo-validate-lead", {
          body: clienteContactId ? { contact_id: Number(clienteContactId) } : { dni: selected.dni, telefono: selected.telefono },
        });
        if (cancel) return;
        if (error || data?.success !== true) throw new Error('No se pudo consultar Kommo');
        const contacto = interpretarContactoPresencial(data);
        setContactoCrm(contacto);
        if (contacto?.tipo === "unico" && !clienteContactId) {
          await persistContactIdCas(supabase, selected.id, contacto.contact_id);
          if (cancel) return;
          setCliente((current) => current?.id === selected.id ? { ...current, kommo_contact_id: contacto.contact_id } : current);
          if (kommoLeadInput.trim()) setAutoVerificar(true);
          void queryClient.invalidateQueries({ queryKey: ["clientes"] });
        }
        const det = interpretarDeteccionLeads(data);
        setDeteccion(det);
        if (det.tipo === "unico" && !kommoLeadInput.trim() && !leadDesdeUrl) {
          elegirLeadDetectado(det.lead.lead_id);
        }
      } catch {
        if (!cancel) setDeteccion({ tipo: "error", mensaje: "No se pudo verificar Kommo. Tus datos locales se conservan. Intenta de nuevo." });
      } finally {
        if (!cancel) setCrmCargando(false);
      }
    })();
    return () => { cancel = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, isFinalize, cliente?.id, cliente?.dni, cliente?.telefono, crmReintento]);

  // A lead validated for a different customer must never survive a customer change.
  const anteriorClienteRef = useRef(cliente?.id);
  useEffect(() => {
    if (anteriorClienteRef.current !== cliente?.id) {
      setVinculoLead({ estado: "idle" });
      if (anteriorClienteRef.current && !leadDesdeUrl) {
        setKommoLeadInput(""); setOrigenCliente("local");
      } else if (kommoLeadId) setAutoVerificar(true);
    }
    anteriorClienteRef.current = cliente?.id;
  }, [cliente?.id]);

  useEffect(() => {
    setVinculoLead({ estado: "idle" });
    if (kommoLeadId) setAutoVerificar(true);
  }, [cliente?.dni, cliente?.telefono, cliente?.kommo_contact_id]);




  const [form, setForm] = useState({
    detalles: "",
    fecha_recoge: "",
    fecha_devuelve: "",
    total: "",
    a_cuenta: "",
    medio_pago: "",
    sede_recojo: "",
    notas: "",
  });

  const [draftMeta, setDraftMeta] = useState<{ savedAt: string | null; hasPending: boolean }>({ savedAt: null, hasPending: false });
  const [totalEditadoManual, setTotalEditadoManual] = useState(false);

  // Compatibilidad: primer disfraz (en finalize es el único).
  const disfraz = disfraces[0] ?? null;
  const anyRequiereTraslado = disfraces.some((d) => d.requiere_traslado);

  const MEDIOS_PAGO = ["TRANSFERENCIA", "VISA", "YAPE", "PLIN", "EFECTIVO"] as const;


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
      nombre: alquiler.contratos?.cliente_nombre_snapshot ?? alquiler.clientes?.nombre ?? "",
      dni: alquiler.contratos?.cliente_dni_snapshot ?? alquiler.clientes?.dni ?? null,
      telefono: alquiler.contratos?.cliente_telefono_snapshot ?? alquiler.clientes?.telefono ?? null,
      direccion: alquiler.contratos?.cliente_direccion_snapshot ?? alquiler.clientes?.direccion ?? null,
      email: null,
      notas: null,
      activo: true,
      created_at: "",
      updated_at: "",
    });

    setForm({
      detalles: alquiler.detalles ?? "",
      fecha_recoge: toInputDate(alquiler.fecha_recoge),
      fecha_devuelve: toInputDate(alquiler.fecha_devuelve),
      total: alquiler.total?.toString() ?? (alquiler.disfraces?.precio_alquiler != null ? String(alquiler.disfraces.precio_alquiler) : ""),
      a_cuenta: alquiler.a_cuenta?.toString() ?? "",
      medio_pago: (alquiler as any).medio_pago ?? "",
      sede_recojo: (alquiler as any).sede_recojo ?? "",
      notas: alquiler.notas ?? "",
    });
    setStep(2); // skip disfraz picker
  }, [open, alquiler]);

  // Fecha calendario de negocio (America/Lima): evita adelantar el día tras las 19:00 en Perú.
  // Se recalcula en cada render: el componente permanece montado aunque el diálogo esté cerrado,
  // así si la página queda abierta de un día al siguiente, el valor no queda obsoleto.
  const minFechaRecoge = hoyNegocioISO();

  // Fecha recomendada de recojo cuando hay traslado (hoy Lima + buffer)
  const fechaRecomendadaTraslado = sumarDiasCalendario(minFechaRecoge, bufferDias);

  // Traslado urgente: se recoge antes de cumplirse el plazo recomendado
  const trasladoUrgente = useMemo(() => {
    if (isFinalize || !anyRequiereTraslado || !form.fecha_recoge) return false;
    return form.fecha_recoge < fechaRecomendadaTraslado;
  }, [isFinalize, anyRequiereTraslado, form.fecha_recoge, fechaRecomendadaTraslado]);


  const reset = () => {
    setStep(1);
    setDisfraces([]);
    setCliente(null);
    setForm({
      detalles: "", fecha_recoge: "", fecha_devuelve: "",
      total: "", a_cuenta: "", medio_pago: "", sede_recojo: "",
      notas: "",
    });
    setTotalEditadoManual(false);
    setEntregaAhora(true);
    setKommoLeadInput("");
    setLeadDesdeUrl(false);
    setLeadDuplicado(null);
    setLeadDuplicadoAceptado(false);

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
    // Viene de "Guardar y alquilar": el disfraz recién creado manda; el borrador
    // anterior se descarta en silencio y nunca limpia el asistente precargado.
    if (initialDisfrazId) {
      clearAlquilerDraft(userId);
      setDraftMeta({ savedAt: null, hasPending: false });
      return;
    }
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
        toast.info(`El disfraz ${result.sku ?? ""} del borrador anterior ya está alquilado o reservado. Se descartó ese borrador.`);
        clearAlquilerDraft(userId);
        setDraftMeta({ savedAt: null, hasPending: false });
        reset();
      } else if (result.reason === "not_available") {
        toast.info(
          `El disfraz del borrador ya no está disponible (estado: ${result.estado ?? "—"}). Cámbialo o descártalo.`
        );
      }
    });
  }, [open, isFinalize, userId, initialDisfrazId]);

  // ---- Borrador con ámbito para el modo finalize / edición ----
  const scope = isFinalize && alquiler?.numero_contrato ? `finalize_${alquiler.numero_contrato}` : null;

  // Lee el borrador pendiente del contrato ANTES de que el auto-guardado lo sobrescriba.
  useEffect(() => {
    if (!open || !scope) return;
    const d = readScopedDraft<{ step: number; form: Record<string, any> }>(scope, userId);
    setDraftMeta({ savedAt: d?.savedAt ?? null, hasPending: !!d });
  }, [open, scope, userId]);

  const hasSomething = () =>
    disfraces.length > 0 || !!cliente || Object.values(form).some((v) => (Array.isArray(v) ? v.length > 0 : !!v));

  /** Guarda el avance inmediatamente (sin esperar al debounce). */
  const flushDraft = () => {
    if (!open) return;
    if (scope) {
      const savedAt = saveScopedDraft(scope, userId, { step, form });
      setDraftMeta((m) => ({ ...m, savedAt }));
      return;
    }
    if (isFinalize) return;
    if (!hasSomething()) return;
    saveAlquilerDraft(userId, { step, disfraces, cliente, form, entregaAhora, kommoLeadInput, totalEditadoManual });
    setDraftMeta((m) => ({ ...m, savedAt: new Date().toISOString() }));
  };

  // Auto-save draft on changes
  useEffect(() => {
    if (!open) return;
    if (!scope && (isFinalize || !hasSomething())) return;
    const t = setTimeout(() => {
      if (scope) {
        const savedAt = saveScopedDraft(scope, userId, { step, form });
        setDraftMeta((m) => ({ ...m, savedAt }));
      } else {
        saveAlquilerDraft(userId, { step, disfraces, cliente, form, entregaAhora, kommoLeadInput, totalEditadoManual });
        setDraftMeta((m) => ({ ...m, savedAt: new Date().toISOString() }));
      }
    }, 250);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, isFinalize, scope, step, disfraces, cliente, form, entregaAhora, kommoLeadInput, totalEditadoManual, userId]);

  // Flush al ocultar/cerrar la pestaña o cambiar de app (móvil incluido)
  useEffect(() => {
    if (!open) return;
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
  }, [open, isFinalize, scope, step, disfraces, cliente, form, entregaAhora, kommoLeadInput, totalEditadoManual, userId]);

  const goStep = (n: Step) => {
    setStep(n);
    // Guardado inmediato al cambiar de paso.
    setTimeout(() => flushDraft(), 0);
  };

  const handleContinueDraft = () => {
    if (scope) {
      const d = readScopedDraft<{ step: number; form: Record<string, any> }>(scope, userId);
      if (!d) { setDraftMeta({ savedAt: null, hasPending: false }); return; }
      if (d.data?.form) setForm((f) => ({ ...f, ...d.data.form }));
      if (d.data?.step) setStep(Math.min(4, Math.max(2, d.data.step)) as Step);
      setDraftMeta({ savedAt: d.savedAt, hasPending: false });
      return;
    }
    const draft = readAlquilerDraft(userId);
    if (!draft) { setDraftMeta({ savedAt: null, hasPending: false }); return; }
    if (draft.disfraces?.length) setDisfraces(draft.disfraces as DisfrazSel[]);
    else if (draft.disfraz) setDisfraces([draft.disfraz as DisfrazSel]);
    if (draft.cliente) setCliente(draft.cliente);
    if (draft.form) {
      setForm((f) => ({ ...f, ...draft.form }));
      // Si el draft trae total guardado, respetarlo y no recalcular auto.
      if (draft.totalEditadoManual || (draft.form.total && draft.form.total !== "")) setTotalEditadoManual(true);
    }
    // Borradores antiguos sin el campo asumen la nueva preselección "se lo lleva ahora".
    setEntregaAhora(draft.entregaAhora !== false);
    if (draft.kommoLeadInput) {
      setKommoLeadInput(draft.kommoLeadInput);
      // El vínculo debe volver a verificarse al retomar el borrador (nunca se asume válido).
      setOrigenCliente("kommo");
    }
    if (draft.step) {
      const target = Math.min(4, Math.max(1, draft.step)) as Step;
      // Si la ficha del cliente del borrador está incompleta, retomar en el paso de cliente.
      const clienteIncompleto = motivosFichaIncompleta(draft.cliente).length > 0;
      setStep(clienteIncompleto && target > 2 ? 2 : target);
      if (clienteIncompleto && target > 2) {
        toast.warning("El borrador tiene datos de cliente incompletos: complétalos antes de continuar.");
      }
    }
    setDraftMeta({ savedAt: draft.savedAt, hasPending: false });
  };

  const handleDiscardDraft = () => {
    if (scope) {
      clearScopedDraft(scope, userId);
      setDraftMeta({ savedAt: null, hasPending: false });
      return;
    }
    clearAlquilerDraft(userId);
    reset();
    setDraftMeta({ savedAt: null, hasPending: false });
  };

  const handleClose = () => {
    // En modo creación NO reseteamos: preservamos el draft para reanudar luego.
    if (isFinalize) reset();
    onClose();
  };

  /** Cierre con confirmación: evita perder el avance por un clic fuera o Escape. */
  const [confirmCloseOpen, setConfirmCloseOpen] = useState(false);
  const isPendingRef = useRef(false);

  const requestClose = () => {
    if (isPendingRef.current) return; // no cerrar mientras se genera el contrato
    if (hasSomething()) { setConfirmCloseOpen(true); return; }
    handleClose();
  };

  const handleOutsideClick = (event: Event) => {
    event.preventDefault();
    const target = event.target;
    if (!(target instanceof Element) || !target.closest("[data-dialog-overlay]")) return;
    if (firmaDialogOpen || entregaInmediataOpen || editClienteOpen || confirmCloseOpen) return;
    requestClose();
  };

  const guardarYSalir = () => {
    flushDraft();
    setConfirmCloseOpen(false);
    handleClose();
  };

  const descartarYSalir = () => {
    if (scope) clearScopedDraft(scope, userId);
    else clearAlquilerDraft(userId);
    reset();
    setDraftMeta({ savedAt: null, hasPending: false });
    setConfirmCloseOpen(false);
    handleClose();
  };


  const total = Number(form.total) || 0;
  const aCuenta = Number(form.a_cuenta) || 0;
  // Con promoción, se cobra el total neto; la garantía queda aparte y sin descuento.
  const neto = totalNeto(total, promocion);
  const resta = neto - aCuenta;

  const faltantesCliente = motivosFichaIncompleta(cliente);
  // Si cambia el cliente o sus datos, la verificación debe repetirse.
  useEffect(() => {
    setIdentidadConfirmada(false);
  }, [cliente?.id, cliente?.nombre, cliente?.dni]);
  const clienteOk = !!cliente && faltantesCliente.length === 0;
  const origenEfectivo = isFinalize ? "local" : origenCliente;
  const vinculoKommoOk = puedeContinuarPaso2(origenEfectivo, vinculoLead, true);
  // Se recalcula en cada render: cambiar de cliente o de lead actualiza el bloqueo solo.
  const conflictoLead = conflictoClienteLead(origenEfectivo, vinculoLead, cliente?.kommo_contact_id);
  const bloqueoCrm = isFinalize ? null : bloqueoCrmPresencial({ cargando: crmCargando, contacto: contactoCrm,
    deteccion, vinculo: vinculoLead, origen: origenCliente });
  const canStep3 = !!disfraz && clienteOk && vinculoKommoOk && !conflictoLead;
  const canConfirm =
    canStep3 && !bloqueoCrm &&
    !!form.fecha_recoge &&
    !!form.fecha_devuelve &&
    !!form.medio_pago &&
    !!form.sede_recojo &&
    aCuenta <= total;

  // Mientras se cargan los datos del usuario no se juzga el almacén (evita aviso falso).
  if (!isFinalize && !profile) {
    return (
      <Dialog open={open} onOpenChange={handleClose}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Nuevo contrato</DialogTitle>
          </DialogHeader>
          <p className="text-sm text-muted-foreground py-4 text-center">Cargando…</p>
        </DialogContent>
      </Dialog>
    );
  }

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

  // La garantía (tipo, monto, N° doc, titular tercero) se captura al firmar RECIBÍ, no aquí.



  /** Autorización comercial opcional: solo tras guardar la firma y nunca bloquea el contrato. */
  const registrarAutorizacionComercial = async (numero: string | null | undefined, casilla: boolean, firmaGuardada: boolean): Promise<ConstanciaComercial | null> => {
    const r = await registrarConsentimientoContrato(numero, casilla, firmaGuardada);
    if (r.estado === "omitido") return null;
    if (r.estado === "ok" && r.constancia) toast.success(r.aviso); else toast.warning(r.aviso, { duration: 10000 });
    return r.estado === "ok" ? r.constancia : null;
  };

  const handleConfirmCreate = async (firmaDataUrl?: string | null, datosRecibi?: DatosRecibi, autorizaComercial = false) => {
    if (!disfraces.length || !cliente) return;
    if (bloqueoCrm || conflictoLead || (origenCliente === "kommo" && vinculoLead.estado !== "valido")) {
      toast.error(bloqueoCrm ?? conflictoLead ?? "Verifica el Lead de Kommo antes de crear el contrato."); return;
    }
    if (aCuenta > neto) { toast.error("A cuenta no puede ser mayor al total"); return; }

    const fechaRecogeIso = new Date(form.fecha_recoge).toISOString();
    const fechaDevuelveIso = new Date(form.fecha_devuelve).toISOString();

    // Si el recojo es urgente (antes del plazo recomendado), el límite del traslado
    // es la propia fecha de recojo; nunca una fecha en el pasado.
    const trasladoFechaLimite = new Date(
      Math.max(
        new Date(fechaRecogeIso).getTime() - bufferDias * 24 * 3600 * 1000,
        Date.now()
      )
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
        clave: claveCreacion.current,
        promocion,
        items,
        cliente_id: cliente.id,
        almacen_destino_id: almacenOperativoId,
        fecha_recoge: fechaRecogeIso,
        fecha_devuelve: fechaDevuelveIso,
        total: total || null,
        a_cuenta: aCuenta || null,
        medio_pago: form.medio_pago || null,
        sede_recojo: form.sede_recojo || null,
        detalles: form.detalles.toUpperCase() || null,
        notas: form.notas || null,
        kommo_lead_id: origenCliente === "kommo" && vinculoLead.estado === "valido" ? vinculoLead.lead.lead_id : null,

      });


      // Persistir firma ACEPTADO en TODAS las filas creadas (directas y con traslado)
      let firmaGuardada = false;
      if (firmaDataUrl) {
        const { data: auth } = await supabase.auth.getUser();
        const allIds = res.rows.map((r) => r.id);
        if (allIds.length) {
          const nowIso = new Date().toISOString();
          const { error: firmaErr } = await supabase
            .from("alquileres")
            .update({
              firma_cliente: firmaDataUrl,
              firma_cliente_at: nowIso,
              firma_cliente_by: auth.user?.id ?? null,
              contrato_generado_at: nowIso,
            } as any)
            .in("id", allIds);
          firmaGuardada = !firmaErr;
        }
      }
      const constanciaComercial = await registrarAutorizacionComercial(res.numero_contrato, autorizaComercial, firmaGuardada);

      const clienteForPDF = {
        nombre: cliente.nombre,
        dni: cliente.dni,
        telefono: cliente.telefono,
        direccion: cliente.direccion,
      };

      // Un único Contrato (con firma ACEPTADO) para todas las filas, sean directas o con traslado.
      const pdfRows = res.rows.map((r) => {
        const d = disfraces.find((x) => x.id === r.disfraz_id);
        if (!d) throw new Error('No se encontró un disfraz del contrato para generar el PDF.');
        return {
          numero_contrato: res.numero_contrato,
          disfraz_id: d.id,
          fecha_recoge: fechaRecogeIso,
          fecha_devuelve: fechaDevuelveIso,
          total: res.descuento ? total - res.descuento : total, a_cuenta: aCuenta,
          importe_original: res.importe_original, descuento: res.descuento,
          garantia: null,
          garantia_tipo: null,
          garantia_doc: null,
          garantia_titular_nombre: null,
          garantia_titular_relacion: null,
          garantia_titular_doc_tipo: null,
          garantia_titular_doc_numero: null,
          medio_pago: form.medio_pago || null,
        sede_recojo: form.sede_recojo || null,
          actividad: "",
          detalles: form.detalles,
          created_at: new Date().toISOString(),
          firma_cliente: firmaDataUrl ?? null,
          firma_cliente_at: firmaDataUrl ? new Date().toISOString() : null,
          autorizacion_comercial: constanciaComercial,
          disfraces: { sku: d.sku, nombre: d.nombre, talla: d.talla },
           contratos: {
             cliente_nombre_snapshot: clienteForPDF.nombre,
             cliente_dni_snapshot: clienteForPDF.dni,
             cliente_telefono_snapshot: clienteForPDF.telefono,
             cliente_direccion_snapshot: clienteForPDF.direccion,
             cliente_acepta_datos_snapshot: cliente.acepta_datos_personales,
           },
        };
      });
      const trasladoNotes = disfraces
        .filter((d) => d.requiere_traslado)
        .map((d) => `${trasladoUrgente ? "TRASLADO URGENTE: " : ""}${d.sku} requiere traslado interno desde ${d.almacen_nombre ?? "—"} → ${almacenOperativo?.nombre ?? "—"} (límite ${new Date(trasladoFechaLimite).toLocaleDateString("es-PE")}). Disfraz se entrega al cliente al recoger.`)
        .join(" · ");
      // En entrega inmediata el PDF definitivo se imprime al final, ya con ambas firmas.
      if (!datosRecibi) generarContratoPDFFromAlquileres(pdfRows, { notas_traslado: trasladoNotes || null });
      // Envío automático a Kommo (no bloquea el flujo de firma)
      // `salida_inmediata` queda sellado en el envío: decide si el WhatsApp de reserva
      // se omite (el cliente se lleva el disfraz ahora y solo recibirá el de entrega).
      dispararEnvioKommo(res.numero_contrato, "ACEPTADO", {
        notas_traslado: trasladoNotes || null,
        salida_inmediata: entregaAhora,
      });

      const continuar = entregaAhora;
      const numeroCreado = res.numero_contrato;

      // Entrega en la misma ventana: se firma el RECIBÍ inmediatamente después de crear.
      if (datosRecibi) {
        const baseId = res.rows[0]?.id;
        if (!baseId) {
          toast.error(`Contrato N° ${numeroCreado} creado, pero no se pudo registrar la entrega. Complétala con el botón «Entregar».`);
        } else {
          try {
            await firmarRecibi.mutateAsync({
              ...datosRecibi,
              id: baseId,
              forzar_traslado_pendiente: true,
            });
            generarContratoPDFByNumero(numeroCreado);
            dispararEnvioKommo(numeroCreado, "RECIBI");
          } catch {
            toast.error(`Contrato N° ${numeroCreado} creado, pero la entrega quedó pendiente. Complétala con el botón «Entregar».`);
          }
        }
      }

      clearAlquilerDraft(userId);
      reset();
      handleClose();

      // Evita que un mismo ?lead_id= quede reutilizable para un segundo contrato.
      onContratoCreado?.(numeroCreado);

      // Continuidad ACEPTADO → RECIBÍ cuando la entrega no se firmó en la misma ventana.
      if (!datosRecibi && continuar && numeroCreado) onEntregaInmediata?.(numeroCreado);


    } catch { /* toast handled in hook */ }
  };

  const handleConfirmFinalize = async (firmaDataUrl?: string | null, autorizaComercial = false) => {
    if (!alquiler || !cliente) return;
    if (aCuenta > total) { toast.error("A cuenta no puede ser mayor al total"); return; }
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
        medio_pago: form.medio_pago || null,
        sede_recojo: form.sede_recojo || null,
        actividad: null,
        detalles: form.detalles.toUpperCase() || null,
        notas: form.notas || null,
        firma_cliente: firmaDataUrl ?? undefined,
      });
      await registrarAutorizacionComercial(updated.numero_contrato, autorizaComercial, !!firmaDataUrl);
      generarContratoPDFByNumero(updated.numero_contrato);
      dispararEnvioKommo(updated.numero_contrato, "ACEPTADO");
      if (scope) clearScopedDraft(scope, userId);
      setDraftMeta({ savedAt: null, hasPending: false });
      handleClose();
    } catch { /* toast handled in hook */ }
  };


  /**
   * Antes de confirmar: si hay un lead de Kommo, avisa (sin bloquear) cuando ese lead
   * ya está asociado a OTRO número de contrato. Requiere confirmación explícita.
   * Devuelve true si se puede continuar.
   */
  const verificarLeadAntesDeConfirmar = async (): Promise<boolean> => {
    if (isFinalize || !kommoLeadId || leadDuplicadoAceptado) return true;
    setLeadChequeando(true);
    try {
      const { numeros, errored } = await buscarContratosConLead(supabase as any, kommoLeadId);
      if (errored) {
        toast.warning("No se pudo verificar si el Lead de Kommo ya tiene contratos. Revisa el vínculo.");
        return true;
      }
      if (numeros.length > 0) {
        setLeadDuplicado({ leadId: kommoLeadId, contratos: numeros });
        return false;
      }
      return true;
    } finally {
      setLeadChequeando(false);
    }
  };

  const handleConfirm = async () => {
    if (bloqueoCrm) { toast.error(bloqueoCrm); return; }
    if (!isFinalize && !identidadConfirmada) {
      toast.error("Confirme nombre y DNI con el documento del cliente antes de firmar.");
      return;
    }
    if (leadInputInvalido) {
      toast.error("El Lead de Kommo debe ser un número entero positivo.");
      return;
    }
    // Guardia final: aunque el paso 2 ya validó, el estado pudo cambiar después.
    if (conflictoLead) {
      toast.error(conflictoLead);
      return;
    }
    if (!isFinalize && origenCliente === "kommo" && vinculoLead.estado !== "valido") {
      toast.error("Verifica el Lead de Kommo antes de crear el contrato.");
      return;
    }
    if (!(await verificarLeadAntesDeConfirmar())) return;
    // El cliente se lo lleva ahora: una sola ventana con firma ACEPTADO + entrega RECIBÍ.
    if (!isFinalize && entregaAhora) {
      setEntregaInmediataOpen(true);
      return;
    }
    if (requiresFirma) {
      setFirmaDialogOpen(true);
      return;
    }
    if (isFinalize) void handleConfirmFinalize();
    else void handleConfirmCreate();
  };


  const handleFirmaConfirm = async (dataUrl: string, opciones?: { autorizaComercial: boolean }) => {
    const autoriza = opciones?.autorizaComercial === true;
    setFirmaLoading(true);
    try {
      if (isFinalize) await handleConfirmFinalize(dataUrl, autoriza);
      else await handleConfirmCreate(dataUrl, undefined, autoriza);
      setFirmaDialogOpen(false);
    } finally {
      setFirmaLoading(false);
    }
  };

  /** Confirmación de la ventana única: crea el contrato y registra la entrega seguida. */
  const handleEntregaInmediata = async (p: { firmaAceptado: string; recibi: DatosRecibi; autorizaComercial?: boolean }) => {
    setFirmaLoading(true);
    try {
      await handleConfirmCreate(p.firmaAceptado, p.recibi, p.autorizaComercial === true);
      setEntregaInmediataOpen(false);
    } finally {
      setFirmaLoading(false);
    }
  };

  const isPending = isFinalize ? generarContrato.isPending : createGrupo.isPending;
  isPendingRef.current = isPending || firmaLoading;

  const title = isEdit
    ? `Editar contrato — N° ${alquiler?.numero_contrato} (Paso ${step} de 4)`
    : isFinalize
      ? `Generar contrato definitivo — N° ${alquiler?.numero_contrato} (Paso ${step} de 4)`
      : `Nuevo contrato de alquiler — Paso ${step} de 4`;


  return (
    <Dialog open={open} onOpenChange={(o) => { if (!o) handleClose(); }}>
      <DialogContent
        className="max-w-2xl max-h-[90vh] overflow-y-auto"
        onPointerDownOutside={handleOutsideClick}
      >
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

        {draftMeta.hasPending && draftMeta.savedAt && (isFinalize ? !!scope : true) && (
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
                <Button size="sm" variant="outline" onClick={handleDiscardDraft}>Empezar de nuevo</Button>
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
              initialDisfrazId={initialDisfrazId}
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
            {!isFinalize && (
              <div className="rounded-md border p-3 space-y-2">
                <div className="text-[10px] uppercase tracking-wide text-muted-foreground">
                  Origen del cliente
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <Button
                    type="button"
                    variant={origenCliente === "local" ? "default" : "outline"}
                    size="sm"
                    onClick={() => setOrigenCliente("local")}
                  >
                    <User className="h-3.5 w-3.5 mr-1" /> Cliente local
                  </Button>
                  <Button
                    type="button"
                    variant={origenCliente === "kommo" ? "default" : "outline"}
                    size="sm"
                    onClick={() => setOrigenCliente("kommo")}
                  >
                    <Link2 className="h-3.5 w-3.5 mr-1" /> Lead de Kommo
                  </Button>
                </div>

                {deteccion?.tipo === "varios" && (
                  <div className="rounded border border-warning/40 bg-warning/10 p-2 text-xs space-y-1">
                    <p className="font-medium">Este cliente tiene varios Leads abiertos en Kommo. Selecciona el Lead correspondiente antes de confirmar el alquiler.</p>
                    <div className="flex flex-wrap gap-1">
                      {deteccion.candidatos.map((c) => (
                        <Button key={c.lead_id} type="button" size="sm" variant="outline"
                          onClick={() => elegirLeadDetectado(c.lead_id)}>
                          #{c.lead_id}{c.lead_nombre ? ` · ${c.lead_nombre}` : ""}
                        </Button>
                      ))}
                    </div>
                  </div>
                )}
                {deteccion?.tipo === "error" && (
                  <div className="text-xs text-muted-foreground space-y-1">
                    <p>{deteccion.mensaje}</p>
                    <Button size="sm" variant="outline" onClick={() => setCrmReintento((n) => n + 1)}>Reintentar</Button>
                  </div>
                )}
                {crmCargando && <p className="text-xs text-muted-foreground">Verificando cliente en Kommo…</p>}
                {contactoCrm?.tipo === "sin_candidatos" && <p className="text-xs text-muted-foreground">Cliente sin contacto CRM. Se creará automáticamente al emitir el contrato.</p>}
                {contactoCrm?.tipo === "unico" && deteccion?.tipo === "ninguno" && <p className="text-xs text-muted-foreground">Contacto Kommo identificado. Se creará un nuevo Lead al emitir el contrato.</p>}
                {(contactoCrm?.tipo === "ambiguo" || contactoCrm?.tipo === "conflicto") && <Alert variant="destructive"><AlertDescription>Encontramos más de una identidad posible en Kommo. Revisa el cliente antes de continuar con la vinculación CRM.</AlertDescription></Alert>}
                {origenCliente === "kommo" && (
                  <div className="space-y-2 pt-1">
                    <Label htmlFor="kommo-lead-paso2" className="text-xs">Lead ID de Kommo</Label>
                    <div className="flex gap-2">
                      <Input
                        id="kommo-lead-paso2"
                        inputMode="numeric"
                        placeholder="Ej. 62104171"
                        value={kommoLeadInput}
                        onChange={(e) => { setKommoLeadInput(e.target.value); setLeadDesdeUrl(false); }}
                        className="max-w-[220px]"
                      />
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        onClick={() => void verificarLeadKommo()}
                        disabled={!kommoLeadId || vinculoLead.estado === "verificando"}
                      >
                        {vinculoLead.estado === "verificando" ? "Verificando…" : "Verificar"}
                      </Button>
                    </div>
                    {leadInputInvalido && (
                      <p className="text-xs text-destructive">
                        El Lead de Kommo debe ser un número entero positivo.
                      </p>
                    )}
                    {vinculoLead.estado === "valido" && (
                      <div className="rounded border border-success/40 bg-success/10 p-2 text-xs space-y-0.5">
                        <p className="font-medium text-success">✓ Lead Kommo vinculado</p>
                        <p>Lead #{vinculoLead.lead.lead_id}</p>
                        <p>Nombre del lead: {vinculoLead.lead.lead_nombre ?? "—"}</p>
                        <p>
                          Contacto principal: {vinculoLead.lead.contacto_nombre ?? "—"} (#{vinculoLead.lead.contact_id})
                          {vinculoLead.lead.contacto_telefono ? ` · ${vinculoLead.lead.contacto_telefono}` : ""}
                        </p>
                        <p>Etapa actual: {vinculoLead.lead.status_id ?? "—"}</p>
                        <p>Estado: Válido</p>
                        {cliente && (() => {
                          const sug = sugerenciasClienteDesdeLead(vinculoLead.lead);
                          return sug.nombre || sug.telefono ? (
                            <p className="text-muted-foreground pt-1">
                              Sugerencia desde Kommo: {sug.nombre ?? "—"}
                              {sug.telefono ? ` · ${sug.telefono}` : ""} (los datos del contrato se
                              editan en la ficha local y no cambian la identidad en Kommo).
                            </p>
                          ) : null;
                        })()}
                      </div>
                    )}
                    {vinculoLead.estado === "invalido" && (
                      <div className="rounded border border-destructive/40 bg-destructive/10 p-2 text-xs text-destructive">
                        {vinculoLead.mensaje}
                      </div>
                    )}
                    {vinculoLead.estado !== "valido" && (
                      <p className="text-[11px] text-muted-foreground">
                        Verifica el lead para continuar. Se usará su contacto principal y su
                        conversación; no se creará otro contacto ni otro lead.
                      </p>
                    )}
                  </div>
                )}
              </div>
            )}
            {!isFinalize && origenCliente === "kommo" && vinculoLead.estado === "valido" && (
              <Badge variant="outline" className="border-primary text-primary text-[11px]">
                Vinculado a Lead Kommo #{vinculoLead.lead.lead_id}
              </Badge>
            )}
            {conflictoLead && (
              <div className="rounded-md border border-destructive/50 bg-destructive/10 p-3 text-xs text-destructive space-y-1">
                <p className="flex items-start gap-1 font-medium">
                  <AlertTriangle className="h-3.5 w-3.5 mt-0.5 shrink-0" />
                  <span>Identidad de Kommo incompatible</span>
                </p>
                <p>{conflictoLead}</p>
                <p className="text-[11px]">
                  No se modificará ningún contacto: elige otro cliente local (o uno nuevo) o revisa
                  la identidad en Kommo antes de continuar.
                </p>
              </div>
            )}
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
            {cliente && !cliente.acepta_datos_personales_at && (
              <ConsentDatosPanel
                cliente={cliente}
                onGranted={(updated) => {
                  setCliente(updated);
                  if (!isFinalize) setStep(3);
                }}
              />
            )}
            {isFinalize && cliente ? (
              cliente.acepta_datos_personales_at ? (
                <div className="rounded-md border p-3 space-y-1 text-sm">
                  <p className="text-xs uppercase tracking-wide text-muted-foreground mb-1">Cliente (editable abajo)</p>
                  <p><b>{cliente.nombre}</b></p>
                  <p className="text-muted-foreground">Doc. {cliente.dni ?? "—"} · Tel {cliente.telefono ?? "—"}</p>
                  <ConsentEstadoLinea cliente={cliente} />
                  <FichaClienteAviso
                    faltantes={faltantesCliente}
                    onEditar={() => setEditClienteOpen(true)}
                  />
                  <Button variant="outline" size="sm" className="mt-2" onClick={() => setStep(3)} disabled={!clienteOk || !vinculoKommoOk || !!conflictoLead}>
                    Continuar
                  </Button>
                </div>
              ) : null
            ) : (
              !cliente && (
                <ClientePicker
                  onSelect={(c) => {
                    setCliente(c);
                  }}
                />
              )
            )}
            {cliente && !isFinalize && cliente.acepta_datos_personales_at && (
              <div className="rounded-md border p-3 text-sm space-y-1">
                <p className="text-xs uppercase tracking-wide text-muted-foreground">Cliente</p>
                <p><b>{cliente.nombre}</b></p>
                <p className="text-xs text-muted-foreground">Doc. {cliente.dni ?? "—"} · Tel {cliente.telefono ?? "—"}</p>
                <ConsentEstadoLinea cliente={cliente} />
                <FichaClienteAviso
                  faltantes={faltantesCliente}
                  onEditar={() => setEditClienteOpen(true)}
                />
                <div className="flex gap-2 pt-1">
                  <Button variant="outline" size="sm" onClick={() => setCliente(null)}>Cambiar cliente</Button>
                  <Button size="sm" onClick={() => setStep(3)} disabled={!clienteOk || !vinculoKommoOk || !!conflictoLead}>Continuar →</Button>
                </div>
              </div>
            )}
          </div>
        )}

        {!isFinalize && step > 2 && bloqueoCrm && (
          <Alert variant="destructive"><AlertDescription>{bloqueoCrm} <Button size="sm" variant="outline" onClick={() => setStep(2)}>Revisar cliente</Button></AlertDescription></Alert>
        )}
        {step === 3 && (
          <div className="space-y-3">
            {!isFinalize && disfraz?.requiere_traslado && (
              <Alert>
                <AlertTriangle className="h-4 w-4" />
                <AlertDescription>
                  Este disfraz está en <b>{disfraz.almacen_nombre}</b>. Requiere traslado interno
                  de <b>{bufferDias === 1 ? "1 día (24 horas)" : `${bufferDias} día(s)`}</b>. Fecha recomendada de recojo: <b>{fmtFechaCalendario(fechaRecomendadaTraslado)}</b>. Puedes elegir una fecha anterior (incluso hoy) bajo coordinación urgente.
                </AlertDescription>
              </Alert>
            )}

            {trasladoUrgente && (
              <Alert variant="destructive">
                <AlertTriangle className="h-4 w-4" />
                <AlertDescription>
                  <b>Traslado urgente:</b> la fecha de recojo elegida no cumple el plazo recomendado
                  de {bufferDias === 1 ? "24 horas" : `${bufferDias} día(s)`}. Debes coordinar el traslado
                  de inmediato; el recojo del cliente podría demorar.
                </AlertDescription>
              </Alert>
            )}


            {isFinalize && cliente && (
              <div className="rounded-md border p-3 space-y-2">
                <p className="text-xs uppercase tracking-wide text-muted-foreground">Datos del cliente</p>
                <div className="grid gap-2 sm:grid-cols-2">
                  <div>
                    <Label>Nombre / Razón social</Label>
                    <Input value={cliente.nombre} onChange={(e) => setCliente({ ...cliente, nombre: e.target.value.toUpperCase() })} />
                  </div>
                  <div>
                    <Label>Documento (DNI / CE / RUC)</Label>
                    <Input value={cliente.dni ?? ""} maxLength={12} placeholder="DNI 8 · CE 8-12 · RUC 11" onChange={(e) => setCliente({ ...cliente, dni: normalizarDoc(e.target.value).slice(0, 12) })} />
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
              <div className="sm:col-span-2">
                <Label id="sede-recojo-label">Sede de recojo y devolución *</Label>
                <div role="radiogroup" aria-labelledby="sede-recojo-label" className="mt-1.5 grid gap-2 sm:grid-cols-2">
                  {EMPRESA.sedes.map((s) => {
                    const sel = form.sede_recojo === s.key;
                    return (
                      <button
                        key={s.key}
                        type="button"
                        role="radio"
                        aria-checked={sel}
                        onClick={() => setForm({ ...form, sede_recojo: s.key })}
                        className={`flex items-start gap-2.5 rounded-lg border p-3 text-left text-sm transition-colors ${sel ? "border-primary bg-primary/5 ring-1 ring-primary" : "border-border hover:bg-muted/50"}`}
                      >
                        <span className={`mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded-full border ${sel ? "border-primary" : "border-muted-foreground/50"}`}>
                          {sel && <span className="h-2 w-2 rounded-full bg-primary" />}
                        </span>
                        <span>
                          <span className="block font-medium">{s.nombre}</span>
                          <span className="block text-xs text-muted-foreground">{s.direccion}</span>
                        </span>
                      </button>
                    );
                  })}
                </div>
                {!form.sede_recojo && <p className="mt-1 text-xs text-muted-foreground">Elige dónde el cliente recoge y devuelve el disfraz.</p>}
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
                <label className="mt-1 flex items-center gap-2 text-xs text-muted-foreground">
                  <input
                    type="checkbox"
                    className="h-3.5 w-3.5"
                    checked={neto > 0 && aCuenta === neto}
                    onChange={(e) => setForm({ ...form, a_cuenta: e.target.checked ? String(neto) : "" })}
                  />
                  Pagó todo (contrato CANCELADO)
                </label>
              </div>
              {!isFinalize && <PromocionContratoPanel clienteId={cliente?.id ?? null} importe={total} aCuenta={aCuenta} seleccion={promocion} onChange={setPromocion} />}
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
              <div className="sm:col-span-2 rounded-md border border-dashed bg-muted/30 p-3 text-xs text-muted-foreground flex items-start gap-2">
                <AlertTriangle className="h-4 w-4 mt-0.5 text-warning shrink-0" />
                <span>
                  La <b>garantía</b> (tipo, N° de documento y monto en efectivo) se registra al momento de
                  firmar <b>RECIBÍ</b>, cuando el cliente entrega físicamente los documentos o el efectivo.
                  El contrato preliminar imprimirá <b>"PENDIENTE DE ENTREGA"</b> en la sección de garantía.
                </span>
              </div>





              <div className="sm:col-span-2">
                <Label>Notas internas</Label>
                <Textarea rows={2} value={form.notas} onChange={(e) => setForm({ ...form, notas: e.target.value })} />
              </div>
            </div>
          </div>
        )}

        {step === 4 && disfraz && cliente && (
          <div className="space-y-4 text-sm">
            <h3 className="font-medium">Resumen del contrato</h3>

            {trasladoUrgente && (
              <Alert variant="destructive">
                <AlertTriangle className="h-4 w-4" />
                <AlertDescription>
                  <b>Traslado urgente:</b> el recojo es antes del plazo recomendado
                  de {bufferDias === 1 ? "24 horas" : `${bufferDias} día(s)`}. Coordina el traslado de inmediato.
                </AlertDescription>
              </Alert>
            )}



            {/* Cliente */}
            <div className="rounded-md border p-3 space-y-1.5">
              <div className="flex items-center gap-2 text-xs uppercase tracking-wide text-muted-foreground">
                <User className="h-3.5 w-3.5" /> Cliente
              </div>
              <p className="font-medium">{cliente.nombre}</p>
              <p className="text-xs text-muted-foreground">
                {cliente.dni ? `Doc. ${cliente.dni}` : "Sin documento"}
                {cliente.telefono ? ` · ${cliente.telefono}` : ""}
              </p>
              <ConsentEstadoLinea cliente={cliente} />
              <FichaClienteAviso faltantes={faltantesCliente} onEditar={() => setEditClienteOpen(true)} />
              {!isFinalize && (
                <label className="flex items-start gap-2 rounded-md border border-primary/40 bg-primary/5 p-2 text-sm cursor-pointer">
                  <Checkbox
                    checked={identidadConfirmada}
                    onCheckedChange={(v) => setIdentidadConfirmada(v === true)}
                    className="mt-0.5"
                    aria-label="Confirmé nombre y DNI con el documento del cliente"
                  />
                  <span>
                    <b>Confirmé nombre y DNI con el documento del cliente</b>
                    <span className="block text-xs text-muted-foreground">
                      Verifique: {cliente?.nombre ?? "—"} · Doc. {cliente?.dni ?? "—"} · Tel. {cliente?.telefono ?? "—"}
                    </span>
                  </span>
                </label>
              )}
              <Button variant="outline" size="sm" className="mt-1" onClick={() => setEditClienteOpen(true)}>
                <UserCog className="h-3.5 w-3.5 mr-2" /> Editar datos del cliente
              </Button>
            </div>

            {/* Disfraces */}
            <div className="rounded-md border p-3 space-y-2">
              <div className="flex items-center gap-2 text-xs uppercase tracking-wide text-muted-foreground">
                <Package className="h-3.5 w-3.5" /> Disfraces ({disfraces.length})
              </div>
              <div className="space-y-2 max-h-72 overflow-y-auto pr-1">
                {disfraces.map((d, idx) => (
                  <div key={d.id} className="rounded-md border bg-muted/30 p-2.5">
                    <div className="flex items-start gap-2">
                      {disfraces.length > 1 && (
                        <span className="shrink-0 inline-flex items-center justify-center h-5 w-5 rounded-full bg-primary text-primary-foreground text-[10px] font-bold">
                          {idx + 1}
                        </span>
                      )}
                      <div className="flex-1 min-w-0">
                        <div className="flex items-start justify-between gap-2">
                          <span className="font-mono text-[11px] text-muted-foreground">{d.sku}</span>
                          <span className="text-xs font-semibold whitespace-nowrap">
                            S/ {Number(d.precio_alquiler ?? 0).toFixed(2)}
                          </span>
                        </div>
                        <p className="font-medium leading-tight truncate">{d.nombre}</p>
                        <div className="flex items-center gap-1.5 flex-wrap mt-0.5 text-[11px] text-muted-foreground">
                          {d.talla && <span>Talla {d.talla}</span>}
                          {d.talla && d.almacen_nombre && <span>·</span>}
                          {d.almacen_nombre && <span>{d.almacen_nombre}</span>}
                          {d.requiere_traslado && (
                            <Badge variant="outline" className="ml-1 h-4 px-1.5 text-[10px] border-warning text-warning">
                              <Truck className="h-2.5 w-2.5 mr-0.5" /> Traslado
                            </Badge>
                          )}
                        </div>
                        <PiezasResumen disfrazId={d.id} />
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* Fechas y pago */}
            <div className="rounded-md border p-3 space-y-2.5">
              <div className="flex items-center gap-2 text-xs uppercase tracking-wide text-muted-foreground">
                <Calendar className="h-3.5 w-3.5" /> Fechas y pago
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div>
                  <div className="text-[10px] uppercase tracking-wide text-muted-foreground">Recoge</div>
                  <div className="text-sm font-medium">
                    {fmtFechaCalendario(form.fecha_recoge)}
                  </div>
                </div>
                <div>
                  <div className="text-[10px] uppercase tracking-wide text-muted-foreground">Devuelve</div>
                  <div className="text-sm font-medium">
                    {fmtFechaCalendario(form.fecha_devuelve)}
                  </div>
                </div>
                <div>
                  <div className="text-[10px] uppercase tracking-wide text-muted-foreground">Total</div>
                  <div className="text-sm font-semibold">S/ {neto.toFixed(2)}</div>
                  {promocion && neto !== total && (
                    <div className="text-[10px] text-muted-foreground" data-testid="resumen-descuento">S/ {total.toFixed(2)} − Dscto. S/ {promocion.descuento.toFixed(2)}</div>
                  )}
                </div>
                <div>
                  <div className="text-[10px] uppercase tracking-wide text-muted-foreground">Resta</div>
                  <div className={`text-sm font-semibold ${resta > 0 ? "text-warning" : "text-success"}`}>
                    S/ {resta.toFixed(2)}
                  </div>
                </div>
              </div>
              <div className="flex items-center gap-3 flex-wrap text-xs text-muted-foreground pt-1 border-t">
                <span className="flex items-center gap-1"><Wallet className="h-3 w-3" /> A cuenta: <b className="text-foreground">S/ {aCuenta.toFixed(2)}</b></span>
                <span>·</span>
                <span>Medio: <b className="text-foreground">{form.medio_pago || "—"}</b></span>
                <span>·</span>
                <span>Garantía: <b className="text-warning">PENDIENTE</b></span>
              </div>
              {!isFinalize && anyRequiereTraslado && (
                <div className="flex items-start gap-2 text-xs text-warning bg-warning/10 border border-warning/30 rounded p-2">
                  <AlertTriangle className="h-3.5 w-3.5 shrink-0 mt-0.5" />
                  <span>Traslado interno requerido para uno o más disfraces.</span>
                </div>
              )}
            </div>

            {!isFinalize && (
              <div className="rounded-md border p-3 space-y-2">
                <div className="flex items-center gap-2 text-xs uppercase tracking-wide text-muted-foreground">
                  <Link2 className="h-3.5 w-3.5" /> Integración Kommo
                </div>
                {origenCliente === "kommo" && vinculoLead.estado === "valido" ? (
                  <div className="space-y-1 text-xs">
                    <Badge variant="outline" className="border-primary text-primary text-[11px]">
                      Vinculado a Lead Kommo #{vinculoLead.lead.lead_id}
                    </Badge>
                    <p className="text-muted-foreground">
                      Contacto principal #{vinculoLead.lead.contact_id}
                      {vinculoLead.lead.contacto_nombre ? ` · ${vinculoLead.lead.contacto_nombre}` : ""}.
                      El vínculo se verificó en el paso 2; aquí es solo informativo.
                    </p>
                  </div>
                ) : (
                  <div className="space-y-1.5">
                    <p className="text-[11px] text-muted-foreground">
                      {bloqueoCrm ?? "Si no hay un Lead abierto, el envío queda pendiente de revisión; no se creará uno automáticamente."}
                    </p>
                    <Button size="sm" variant="outline" onClick={() => setStep(2)}>Revisar vínculo Kommo</Button>
                  </div>
                )}
                {leadDuplicado && (
                  <div className="rounded border border-warning/40 bg-warning/10 p-2 space-y-2 text-xs text-warning">
                    <p className="flex items-start gap-1">
                      <AlertTriangle className="h-3.5 w-3.5 mt-0.5 shrink-0" />
                      <span>
                        El Lead Kommo #{leadDuplicado.leadId} ya está asociado al contrato{" "}
                        <b>N° {leadDuplicado.contratos.join(", N° ")}</b>. Confirma si aun así quieres
                        vincular este contrato nuevo al mismo lead.
                      </span>
                    </p>
                    <div className="flex gap-2">
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => { setLeadDuplicadoAceptado(true); setLeadDuplicado(null); }}
                      >
                        Sí, usar el mismo lead
                      </Button>
                      <Button
                        size="sm"
                        variant="ghost"
                        onClick={() => { setKommoLeadInput(""); setLeadDesdeUrl(false); }}
                      >
                        Quitar vínculo
                      </Button>
                    </div>
                  </div>
                )}
                {leadDuplicadoAceptado && kommoLeadId && (
                  <p className="text-[11px] text-muted-foreground">
                    Vínculo confirmado con el Lead Kommo #{kommoLeadId}.
                  </p>
                )}
              </div>
            )}



            {!isFinalize && (
              <div className="rounded-lg border p-3 space-y-2">
                <div className="text-[10px] uppercase tracking-wide text-muted-foreground">
                  ¿El cliente se lleva el disfraz ahora?
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setEntregaAhora(true)}
                    className={`text-left rounded-md border p-2.5 transition-colors ${
                      entregaAhora ? "border-primary bg-primary/10" : "hover:bg-muted/50"
                    }`}
                  >
                    <div className="text-sm font-semibold">El cliente se lo lleva ahora</div>
                    <div className="text-xs text-muted-foreground">
                      Tras firmar ACEPTADO se abre la entrega y firma RECIBÍ sin salir de la atención.
                    </div>
                  </button>
                  <button
                    type="button"
                    onClick={() => setEntregaAhora(false)}
                    className={`text-left rounded-md border p-2.5 transition-colors ${
                      !entregaAhora ? "border-primary bg-primary/10" : "hover:bg-muted/50"
                    }`}
                  >
                    <div className="text-sm font-semibold">Lo recogerá después</div>
                    <div className="text-xs text-muted-foreground">
                      Se firma ACEPTADO y RECIBÍ queda pendiente para cuando el cliente regrese.
                    </div>
                  </button>
                </div>
                {entregaAhora && anyRequiereTraslado && (
                  <div className="flex items-start gap-2 text-xs text-warning">
                    <AlertTriangle className="h-3.5 w-3.5 shrink-0 mt-0.5" />
                    <span>
                      Hay traslado interno pendiente: al entregar se pedirá confirmación, tal como hoy.
                    </span>
                  </div>
                )}
              </div>
            )}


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
          {draftMeta.savedAt ? (
            <span className="text-[11px] text-muted-foreground">
              ✓ Borrador guardado {formatDistanceToNow(new Date(draftMeta.savedAt), { addSuffix: true, locale: es })}
            </span>
          ) : <span />}
          <div className="flex gap-2">
          {step > (isFinalize ? 2 : 1) && (
            <Button variant="outline" onClick={() => goStep((step - 1) as Step)}>Atrás</Button>
          )}
          {step === 2 && isFinalize && <Button onClick={() => goStep(3)} disabled={!canStep3}>Siguiente</Button>}
          {step === 3 && <Button onClick={() => goStep(4)} disabled={!canConfirm}>Siguiente</Button>}
          {step === 4 && (
            <Button onClick={() => void handleConfirm()} disabled={isPending || leadChequeando || leadInputInvalido || !!bloqueoCrm || (!isFinalize && !identidadConfirmada)}>
              {isPending
                ? "Guardando…"
                : isEdit
                  ? "Guardar y reimprimir contrato"
                  : isFinalize
                    ? "Generar e imprimir contrato"
                    : entregaAhora
                      ? "Generar contrato y entregar"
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
        clienteId={cliente?.id ?? null}
        clienteNombre={cliente?.nombre}
        clienteDni={cliente?.dni ?? null}
        clienteTelefono={cliente?.telefono ?? null}
        clienteDireccion={cliente?.direccion ?? null}
        onClienteActualizado={(c) => setCliente({ ...(cliente as Cliente), ...c })}
        disfrazSku={disfraz?.sku}
        disfrazNombre={disfraz?.nombre}
        onConfirm={handleFirmaConfirm}
        ofrecerAutorizacionComercial={seOfreceAutorizacionComercial(CONSENTIMIENTO_EN_CONTRATO_HABILITADO, cliente)}
        loading={firmaLoading}
      />

      <EntregaInmediataDialog
        open={entregaInmediataOpen}
        onClose={() => !firmaLoading && setEntregaInmediataOpen(false)}
        loading={firmaLoading}
        clienteId={cliente?.id ?? null}
        clienteNombre={cliente?.nombre}
        clienteDni={cliente?.dni ?? null}
        clienteTelefono={cliente?.telefono ?? null}
        clienteDireccion={cliente?.direccion ?? null}
        onClienteActualizado={(c) => setCliente({ ...(cliente as Cliente), ...c })}
        disfraces={disfraces.map((d) => ({ sku: d.sku, nombre: d.nombre, talla: d.talla }))}
        total={total}
        aCuenta={aCuenta}
        requiereTraslado={anyRequiereTraslado}
        onConfirm={handleEntregaInmediata}
        ofrecerAutorizacionComercial={seOfreceAutorizacionComercial(CONSENTIMIENTO_EN_CONTRATO_HABILITADO, cliente)}
      />

      <ClienteEditDialog
        cliente={cliente ? (cliente as any) : null}
        open={editClienteOpen}
        onClose={() => setEditClienteOpen(false)}
        onSaved={(c) => setCliente({ ...(cliente as Cliente), ...c })}
      />

      <AlertDialog open={confirmCloseOpen} onOpenChange={setConfirmCloseOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>¿Cerrar sin terminar el contrato?</AlertDialogTitle>
            <AlertDialogDescription>
              Puedes guardar lo avanzado y continuar más tarde desde este mismo equipo.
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
    </Dialog>
  );
}

function FichaClienteAviso({ faltantes, onEditar }: { faltantes: string[]; onEditar: () => void }) {
  if (!faltantes.length) return null;
  return (
    <div className="mt-2 rounded-md border border-warning/40 bg-warning/10 p-2 text-xs text-warning space-y-1">
      <p className="flex items-start gap-1">
        <AlertTriangle className="h-3.5 w-3.5 mt-0.5 shrink-0" />
        <span>
          Ficha de cliente incompleta: falta {faltantes.join(", ")}. Complétala antes de generar el contrato.
        </span>
      </p>
      <Button variant="outline" size="sm" onClick={onEditar}>Completar datos del cliente</Button>
    </div>
  );
}


function ConsentEstadoLinea({ cliente }: { cliente: Cliente }) {
  if (!cliente.acepta_datos_personales_at) return null;
  const fecha = new Date(cliente.acepta_datos_personales_at).toLocaleDateString("es-PE");
  if (cliente.acepta_datos_personales) {
    return (
      <p className="text-xs text-success flex items-start gap-1 mt-1">
        <ShieldCheck className="h-3 w-3 mt-0.5 shrink-0" />
        <span>Cláusula 6 – Protección de Datos: autorizada el {fecha}.</span>
      </p>
    );
  }
  return (
    <p className="text-xs text-muted-foreground flex items-start gap-1 mt-1">
      <ShieldCheck className="h-3 w-3 mt-0.5 shrink-0" />
      <span>
        Cláusula 6 – Protección de Datos: <b>no autorizada</b> el {fecha}. Los datos se usan solo para
        ejecutar el contrato (Art. 14.5 Ley N° 29733). No se enviarán comunicaciones comerciales.
      </span>
    </p>
  );
}

function ConsentDatosPanel({
  cliente,
  onGranted,
}: {
  cliente: Cliente;
  onGranted: (updated: Cliente) => void;
}) {
  const [respuesta, setRespuesta] = useState<"si" | "no" | null>(null);
  const [saving, setSaving] = useState(false);

  const confirmar = async () => {
    if (respuesta === null) return;
    setSaving(true);
    try {
      const nowIso = new Date().toISOString();
      const acepta = respuesta === "si";
      const { data, error } = await supabase
        .from("clientes")
        .update({
          acepta_datos_personales: acepta,
          acepta_datos_personales_at: nowIso,
          acepta_datos_personales_version: CONSENT_DATOS_VERSION,
        } as any)
        .eq("id", cliente.id)
        .select()
        .single();
      if (error) throw error;
      toast.success(acepta ? "Consentimiento registrado" : "Respuesta registrada: no autoriza");
      onGranted(data as unknown as Cliente);
    } catch (e: any) {
      toast.error("No se pudo registrar la respuesta: " + (e?.message ?? ""));
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="rounded-md border border-warning/40 bg-warning/5 p-3 space-y-2">
      <div className="flex items-start gap-2 text-xs">
        <ShieldCheck className="h-4 w-4 text-warning shrink-0 mt-0.5" />
        <p>
          <b>Cláusula 6 – Protección de Datos (Ley N° 29733).</b> Consulta al cliente
          <b> {cliente.nombre}</b> si autoriza a Disfraces Comercial Julissa S.A.C. a tratar sus
          datos personales para comunicaciones relacionadas al servicio. Si <b>no autoriza</b>,
          el contrato igual puede continuar: los datos se usarán solo para su ejecución
          (Art. 14.5 Ley N° 29733).
        </p>
      </div>

      <div className="space-y-1.5">
        <label className="flex items-start gap-2 text-xs cursor-pointer select-none rounded border border-transparent hover:border-border p-1.5">
          <input
            type="radio"
            name={`consent-${cliente.id}`}
            checked={respuesta === "si"}
            onChange={() => setRespuesta("si")}
            className="mt-0.5"
          />
          <span>
            <b>Sí autoriza</b> el tratamiento de sus datos personales (cláusula 6).
          </span>
        </label>
        <label className="flex items-start gap-2 text-xs cursor-pointer select-none rounded border border-transparent hover:border-border p-1.5">
          <input
            type="radio"
            name={`consent-${cliente.id}`}
            checked={respuesta === "no"}
            onChange={() => setRespuesta("no")}
            className="mt-0.5"
          />
          <span>
            <b>No autoriza.</b> Continuar solo para ejecutar el contrato. No se enviarán
            comunicaciones comerciales.
          </span>
        </label>
      </div>

      <div className="flex justify-end">
        <Button size="sm" onClick={confirmar} disabled={respuesta === null || saving}>
          {saving ? "Guardando…" : "Registrar respuesta"}
        </Button>
      </div>
    </div>
  );
}


function PiezasResumen({ disfrazId }: { disfrazId: string }) {


  const { data: piezas = [], isLoading } = usePiezas(disfrazId);

  if (isLoading) {
    return (
      <div className="mt-2 pt-2 border-t border-border/60">
        <div className="text-[10px] uppercase tracking-wide text-muted-foreground mb-1">Piezas</div>
        <div className="flex gap-1 flex-wrap">
          {[1, 2, 3].map((i) => (
            <div key={i} className="h-4 w-14 rounded bg-muted animate-pulse" />
          ))}
        </div>
      </div>
    );
  }

  if (piezas.length === 0) {
    return (
      <div className="mt-2 pt-2 border-t border-border/60">
        <div className="text-[10px] uppercase tracking-wide text-muted-foreground italic">
          Sin piezas registradas
        </div>
      </div>
    );
  }

  const chipClass = (estado: string) => {
    if (estado === "perdido") return "bg-destructive/10 text-destructive border-destructive/30";
    if (estado === "dañado" || estado === "en_reparacion") return "bg-warning/10 text-warning border-warning/30";
    return "bg-background border-border text-foreground";
  };

  return (
    <div className="mt-2 pt-2 border-t border-border/60">
      <div className="text-[10px] uppercase tracking-wide text-muted-foreground mb-1">
        Piezas ({piezas.length})
      </div>
      <div className="flex gap-1 flex-wrap">
        {piezas.map((p) => (
          <span
            key={p.id}
            className={`inline-flex items-center px-1.5 py-0.5 rounded border text-[10px] ${chipClass(p.estado_pieza)}`}
            title={p.estado_pieza !== "ok" ? p.estado_pieza : undefined}
          >
            {p.nombre_pieza}
          </span>
        ))}
      </div>
    </div>
  );
}
