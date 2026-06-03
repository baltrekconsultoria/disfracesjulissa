import { useState, useEffect, useRef } from "react";
import {
  Dialog, DialogContent, DialogHeader, DialogTitle,
} from "@/components/ui/dialog";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from "@/components/ui/select";
import { Label } from "@/components/ui/label";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { Badge } from "@/components/ui/badge";
import {
  CATEGORIAS, GENEROS, CONDICIONES, SUBCATEGORIAS, TEMPORADAS, TALLAS_POR_GENERO,
  ESTADOS_ALQUILER, CATEGORIAS_VESTUARIO, SUBCATEGORIAS_VESTUARIO,
  CATEGORIAS_MUNECO, SUBCATEGORIAS_MUNECO,
  useCreateDisfraz, useCreatePieza, useUpdateDisfraz,
  useUpdatePieza, useDeletePieza, usePiezas,
  type Disfraz, type DisfrazCondicion, type DisfrazEstadoAlquiler,
} from "@/hooks/useDisfraces";
import { MultiSelect } from "@/components/ui/multi-select";
import { useClientes } from "@/hooks/useClientes";
import UbicacionQuickSelect, { pushReciente } from "./alta/UbicacionQuickSelect";
import { useAuth } from "@/hooks/useAuth";
import { useTaxonomiaValues } from "@/hooks/useTaxonomias";
import { toast } from "sonner";
import PiezasBuilder, { type PiezaDraft } from "./alta/PiezasBuilder";
import { ChevronLeft, ChevronRight, Loader2, Save, Search, Sparkles, X } from "lucide-react";
import QRLabelPrint, { type BatchItem } from "./QRLabelPrint";
import { useDebounce } from "@/hooks/useDebounce";
import SubcategoriaSuggestions from "./SubcategoriaSuggestions";

const FORM_STEPS = [
  { key: "identificacion", label: "Identificación" },
  { key: "ubicacion", label: "Ubicación" },
  { key: "piezas", label: "Piezas" },
  { key: "condicion", label: "Condición" },
] as const;

interface FormData {
  nombre: string;
  cantidad: number;
  categoria: string;
  subcategoria: string;
  categoria_vestuario: string;
  subcategorias: string[];
  genero: string;
  talla: string;
  temporada: string;
  precio_alquiler: string;
  estado_alquiler: DisfrazEstadoAlquiler;
  ubicacion_id: string | null;
  ubicacion_path: string | null;
  piezas: PiezaDraft[];
  condicion_general: DisfrazCondicion;
  cliente_id: string | null;
}

const INITIAL: FormData = {
  nombre: "", cantidad: 1, categoria: "vestuario", subcategoria: "",
  categoria_vestuario: "", subcategorias: [],
  genero: "adulto",
  talla: "", temporada: "", precio_alquiler: "", estado_alquiler: "disponible",
  ubicacion_id: null, ubicacion_path: null,
  piezas: [], condicion_general: "nuevo",
  cliente_id: null,
};

interface Props {
  open: boolean;
  onClose: () => void;
  disfraz?: Disfraz | null;
}

export default function DisfrazForm({ open, onClose, disfraz }: Props) {
  const isEditing = !!disfraz;
  const [step, setStep] = useState(0);
  const [form, setForm] = useState<FormData>(INITIAL);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [createdDisfraz, setCreatedDisfraz] = useState<{ id: string; sku: string; nombre: string } | null>(null);
  const [createdBatch, setCreatedBatch] = useState<Array<{ id: string; sku: string }> | null>(null);
  const sugeridasMostradas = useRef<Set<string>>(new Set());
  const [originalPiezaIds, setOriginalPiezaIds] = useState<Set<string>>(new Set());
  const [clienteSearch, setClienteSearch] = useState("");
  const debouncedClienteSearch = useDebounce(clienteSearch, 300);
  const { data: clientes } = useClientes(debouncedClienteSearch || undefined);

  const { profile } = useAuth();
  const createMutation = useCreateDisfraz();
  const updateMutation = useUpdateDisfraz();
  const createPieza = useCreatePieza();
  const updatePieza = useUpdatePieza();
  const deletePieza = useDeletePieza();

  // Taxonomías editables (con fallback a constantes legacy si la BD aún no responde)
  const catVestDb = useTaxonomiaValues("categoria_vestuario");
  const catMunDb = useTaxonomiaValues("categoria_muneco");
  const subVestDb = useTaxonomiaValues("subcategoria_vestuario");
  const subMunDb = useTaxonomiaValues("subcategoria_muneco");
  const temporadasDb = useTaxonomiaValues("temporada");
  const tallaAdultoDb = useTaxonomiaValues("talla", "adulto");
  const tallaNinoDb = useTaxonomiaValues("talla", "niño");

  const { data: existingPiezas } = usePiezas(isEditing && open ? disfraz!.id : null);

  // Reset on open
  useEffect(() => {
    if (!open) return;
    if (isEditing && disfraz) {
      setForm({
        nombre: disfraz.nombre,
        cantidad: 0,
        categoria: disfraz.categoria,
        subcategoria: disfraz.subcategoria ?? "",
        categoria_vestuario: (disfraz as any).categoria_vestuario ?? "",
        subcategorias: (disfraz as any).subcategorias ?? [],
        genero: disfraz.genero,
        talla: disfraz.talla ?? "",
        temporada: disfraz.temporada ?? "",
        precio_alquiler: disfraz.precio_alquiler != null ? String(disfraz.precio_alquiler) : "",
        estado_alquiler: (disfraz as any).estado_alquiler ?? "disponible",
        ubicacion_id: disfraz.ubicacion_id,
        ubicacion_path: disfraz.ubicaciones?.path ?? null,
        piezas: [],
        condicion_general: disfraz.condicion_general,
        cliente_id: null,
      });
    } else {
      setForm(INITIAL);
      setOriginalPiezaIds(new Set());
    }
    setStep(0);
    setErrors({});
  }, [open, disfraz?.id]);

  // Populate piezas for editing
  useEffect(() => {
    if (!isEditing || !existingPiezas || !open) return;
    const drafts: PiezaDraft[] = existingPiezas.map((p) => ({
      key: p.id,
      nombre_pieza: p.nombre_pieza,
      estado_pieza: p.estado_pieza,
      observaciones: p.observaciones ?? "",
    }));
    setForm((prev) => ({ ...prev, piezas: drafts }));
    setOriginalPiezaIds(new Set(existingPiezas.map((p) => p.id)));
  }, [existingPiezas, open, isEditing]);

  const set = <K extends keyof FormData>(key: K, value: FormData[K]) => {
    setForm((prev) => {
      const next = { ...prev, [key]: value };
      // Reset talla when genero changes
      if (key === "genero") next.talla = "";
      // Reset clasificación al cambiar Disfraz (vestuario/muñeco)
      if (key === "categoria") {
        next.subcategoria = "";
        next.categoria_vestuario = "";
        next.subcategorias = [];
      }
      // Auto-set estado_alquiler when condicion changes
      if (key === "condicion_general" && (value === "dañado" || value === "desgastado")) {
        next.estado_alquiler = "observado";
      }
      return next;
    });
    setErrors((prev) => { const next = { ...prev }; delete next[key]; return next; });
  };

  const validateStep = (): boolean => {
    const errs: Record<string, string> = {};
    if (step === 0 && !form.nombre.trim()) errs.nombre = "Nombre requerido";
    if (step === 2) {
      form.piezas.forEach((p, i) => {
        if (!p.nombre_pieza.trim()) errs[`pieza_${i}`] = `Pieza ${i + 1}: nombre requerido`;
      });
    }
    if (step === 3 && form.estado_alquiler === "alquilado" && !form.cliente_id) {
      errs.cliente_id = "Debe seleccionar un cliente para el alquiler";
    }
    setErrors(errs);
    return Object.keys(errs).length === 0;
  };

  const next = () => { if (validateStep()) setStep((s) => Math.min(s + 1, FORM_STEPS.length - 1)); };
  const prev = () => setStep((s) => Math.max(s - 1, 0));

  const isPending = createMutation.isPending || updateMutation.isPending || createPieza.isPending || updatePieza.isPending || deletePieza.isPending;

  const handleSubmit = async () => {
    if (!validateStep()) return;
    if (isPending) return;

    // Pre-check for duplicates (solo en edición o cantidad=1; con cantidad>1 es esperado tener varias unidades idénticas)
    if (isEditing || (form.cantidad || 1) === 1) {
      let dupCheck = supabase
        .from("disfraces")
        .select("sku, nombre")
        .eq("activo", true)
        .eq("categoria", form.categoria as any)
        .ilike("nombre", form.nombre.trim());

      const tallaNorm = form.talla?.trim() || "";
      if (tallaNorm) {
        dupCheck = dupCheck.eq("talla", tallaNorm);
      } else {
        dupCheck = dupCheck.or("talla.is.null,talla.eq.");
      }

      // Exclude current record when editing
      if (isEditing && disfraz?.id) {
        dupCheck = dupCheck.neq("id", disfraz.id);
      }

      const { data: existing } = await dupCheck.limit(1);
      if (existing && existing.length > 0 && !isEditing) {
        // Solo informativo en alta unitaria; permitimos continuar si el usuario insiste vía cantidad
        toast.message(`Ya existe ${existing[0].sku} (${existing[0].nombre}) con mismos datos. Se registrará una unidad adicional.`);
      }
    }

    // Force observado if condition is damaged
    const finalEstado = (form.condicion_general === "dañado" || form.condicion_general === "desgastado")
      ? "observado" : form.estado_alquiler;

    const payload: any = {
      nombre: form.nombre,
      categoria: form.categoria,
      genero: form.genero,
      condicion_general: form.condicion_general,
      estado_alquiler: finalEstado,
      subcategoria: null,
      categoria_vestuario: form.categoria_vestuario || null,
      subcategorias: form.subcategorias,
      talla: form.talla || null,
      temporada: form.temporada || null,
      precio_alquiler: parseFloat(form.precio_alquiler) || null,
      descripcion: null,
      notas: null,
      ...(isEditing ? {} : { sku: "" }),
    };

    // Only include ubicacion_id if it changed (avoids re-triggering leaf-node validation)
    const ubicacionChanged = !isEditing || (form.ubicacion_id || null) !== (disfraz?.ubicacion_id || null);
    if (ubicacionChanged) {
      payload.ubicacion_id = form.ubicacion_id || null;
    }

    try {
      // Add created_by for new disfraces
      if (!isEditing) {
        const { data: { user } } = await supabase.auth.getUser();
        if (user) payload.created_by = user.id;
      }

      if (isEditing) {
        const disfrazId = disfraz!.id;
        const previousEstado = (disfraz as any).estado_alquiler;
        await updateMutation.mutateAsync({ id: disfrazId, ...payload });

        const currentKeys = new Set(form.piezas.map((p) => p.key));
        for (const origId of originalPiezaIds) {
          if (!currentKeys.has(origId)) {
            await deletePieza.mutateAsync({ id: origId, disfrazId });
          }
        }
        for (let i = 0; i < form.piezas.length; i++) {
          const p = form.piezas[i];
          if (!p.nombre_pieza.trim()) continue;
          if (originalPiezaIds.has(p.key)) {
            const orig = existingPiezas?.find((ep) => ep.id === p.key);
            const changed = orig?.nombre_pieza !== p.nombre_pieza || orig?.estado_pieza !== p.estado_pieza || (orig?.observaciones ?? "") !== p.observaciones || orig?.orden !== i;
            if (changed) {
              await updatePieza.mutateAsync({ id: p.key, nombre_pieza: p.nombre_pieza, estado_pieza: p.estado_pieza, observaciones: p.observaciones || null, orden: i });
            }
          } else {
            await createPieza.mutateAsync({ disfraz_id: disfrazId, nombre_pieza: p.nombre_pieza, estado_pieza: p.estado_pieza, observaciones: p.observaciones || null, orden: i });
          }
        }

        // Auto-create alquiler when changing to "alquilado"
        // Alquiler creation is now handled by database trigger (trg_sync_disfraz_alquiler)
        // Client-side "best effort" as backup — trigger guarantees it regardless
        if (finalEstado === "alquilado" && previousEstado !== "alquilado") {
          if (form.cliente_id) {
            await supabase.from("alquileres").upsert({
              disfraz_id: disfrazId,
              cliente_id: form.cliente_id,
              estado: "activo",
              monto: parseFloat(form.precio_alquiler) || null,
              notas: "Alquiler creado desde inventario",
            } as any, { onConflict: "disfraz_id", ignoreDuplicates: true });
          }
          await supabase.from("movimientos").insert({
            disfraz_id: disfrazId,
            tipo: "salida",
            motivo: "Alquiler registrado desde inventario",
          } as any);
        }

        // Crear unidades hermanas adicionales si el usuario lo solicitó
        const cantidadExtra = Math.max(0, Math.min(50, form.cantidad || 0));
        if (cantidadExtra > 0) {
          const hermanaPayload = { ...payload };
          delete hermanaPayload.id;
          hermanaPayload.sku = "";
          // Forzar ubicación en hermanas (aunque no haya cambiado en la edición)
          hermanaPayload.ubicacion_id = form.ubicacion_id || null;
          const { data: { user } } = await supabase.auth.getUser();
          if (user) hermanaPayload.created_by = user.id;

          const createdItems: Array<{ id: string; sku: string }> = [];
          for (let u = 0; u < cantidadExtra; u++) {
            const created = await createMutation.mutateAsync(hermanaPayload);
            createdItems.push({ id: created.id, sku: created.sku });
            for (let i = 0; i < form.piezas.length; i++) {
              const p = form.piezas[i];
              if (!p.nombre_pieza.trim()) continue;
              await createPieza.mutateAsync({ disfraz_id: created.id, nombre_pieza: p.nombre_pieza, estado_pieza: p.estado_pieza, observaciones: p.observaciones || null, orden: i });
            }
          }

          toast.success(`Disfraz actualizado y ${cantidadExtra} unidad${cantidadExtra > 1 ? "es" : ""} adicional${cantidadExtra > 1 ? "es" : ""} creada${cantidadExtra > 1 ? "s" : ""}`);

          if (form.ubicacion_id && form.ubicacion_path) {
            pushReciente(profile?.dni, { id: form.ubicacion_id, path: form.ubicacion_path });
          }

          if (cantidadExtra === 1) {
            const first = createdItems[0];
            setCreatedDisfraz({ id: first.id, sku: first.sku, nombre: form.nombre });
          } else {
            setCreatedBatch(createdItems);
          }
          return;
        }
      } else {
        const cantidad = Math.max(1, Math.min(50, form.cantidad || 1));
        const createdItems: Array<{ id: string; sku: string }> = [];
        for (let u = 0; u < cantidad; u++) {
          const created = await createMutation.mutateAsync(payload);
          createdItems.push({ id: created.id, sku: created.sku });
          for (let i = 0; i < form.piezas.length; i++) {
            const p = form.piezas[i];
            if (!p.nombre_pieza.trim()) continue;
            await createPieza.mutateAsync({ disfraz_id: created.id, nombre_pieza: p.nombre_pieza, estado_pieza: p.estado_pieza, observaciones: p.observaciones || null, orden: i });
          }

          // Auto-create alquiler solo si la unidad arranca como "alquilado" (típicamente solo cantidad=1)
          if (finalEstado === "alquilado" && form.cliente_id) {
            await supabase.from("alquileres").insert({
              disfraz_id: created.id,
              cliente_id: form.cliente_id,
              estado: "activo",
              monto: parseFloat(form.precio_alquiler) || null,
              notas: "Alquiler creado desde alta de inventario",
            } as any);
            await supabase.from("movimientos").insert({
              disfraz_id: created.id,
              tipo: "salida",
              motivo: "Alquiler registrado desde alta de inventario",
            } as any);
          }
        }

        // Registrar feedback de sugerencias (no bloquea el flujo si falla)
        if (!isEditing && sugeridasMostradas.current.size > 0) {
          const sugeridas = Array.from(sugeridasMostradas.current);
          const aceptadas = sugeridas.filter((v) => form.subcategorias.includes(v));
          supabase.from("subcategoria_suggestions_feedback").insert({
            nombre: form.nombre,
            categoria: form.categoria === "vestuario" ? "subcategoria_vestuario" : "subcategoria_muneco",
            sugeridas,
            aceptadas,
            user_id: profile?.id ?? null,
          } as any).then(() => {});
        }


        // Guardar ubicación en recientes del usuario
        if (form.ubicacion_id && form.ubicacion_path) {
          pushReciente(profile?.dni, { id: form.ubicacion_id, path: form.ubicacion_path });
        }



        // Show QR print dialog (single o lote)
        if (cantidad > 1) {
          setCreatedBatch(createdItems);
        } else {
          const first = createdItems[0];
          setCreatedDisfraz({ id: first.id, sku: first.sku, nombre: form.nombre });
        }
        return;
      }
      // Guardar ubicación en recientes (edición)
      if (form.ubicacion_id && form.ubicacion_path) {
        pushReciente(profile?.dni, { id: form.ubicacion_id, path: form.ubicacion_path });
      }
      onClose();
      setForm(INITIAL);
      setStep(0);
    } catch {
      // handled by mutation hooks
    }
  };

  const currentStep = FORM_STEPS[step];

  return (
    <>
    <Dialog open={open && !createdDisfraz && !createdBatch} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto p-0">
        <DialogHeader className="px-6 pt-6 pb-0">
          <DialogTitle className="font-display text-xl">
            {isEditing ? "Editar Disfraz" : "Alta de Disfraz"}
          </DialogTitle>
          <div className="flex items-center gap-2 flex-wrap">
            {isEditing && (
              <p className="text-xs text-muted-foreground">
                SKU: <span className="font-mono">{disfraz!.sku}</span> · Auditoría automática
              </p>
            )}
          </div>
        </DialogHeader>

        {/* Step indicator */}
        <div className="px-6 pt-3">
          <div className="flex items-center gap-1">
            {FORM_STEPS.map((s, i) => (
              <div key={s.key} className="flex items-center gap-1 flex-1">
                <button
                  type="button"
                  onClick={() => setStep(i)}
                  className={`flex items-center gap-1.5 text-xs font-medium px-2 py-1 rounded-full transition-colors cursor-pointer ${
                    i === step ? "bg-primary text-primary-foreground"
                      : i < step ? "bg-primary/15 text-primary"
                        : "bg-muted text-muted-foreground hover:bg-muted/80"
                  }`}
                >
                  <span className="w-5 h-5 rounded-full border flex items-center justify-center text-[10px] font-bold border-current">{i + 1}</span>
                  <span className="hidden sm:inline">{s.label}</span>
                </button>
                {i < FORM_STEPS.length - 1 && (
                  <div className={`flex-1 h-px ${i < step ? "bg-primary/30" : "bg-border"}`} />
                )}
              </div>
            ))}
          </div>
        </div>

        {/* Step content */}
        <div className="px-6 py-4 min-h-[280px]">
          {currentStep.key === "identificacion" && (
            <div className="space-y-4">
              <div>
                <Label htmlFor="nombre">Nombre *</Label>
                <Input id="nombre" placeholder="Princesa Elsa Talla M" value={form.nombre} onChange={(e) => set("nombre", e.target.value.toUpperCase())} className={errors.nombre ? "border-destructive" : ""} />
                {errors.nombre && <p className="text-xs text-destructive mt-1">{errors.nombre}</p>}
              </div>

              {(() => {
                const minCant = isEditing ? 0 : 1;
                const label = isEditing ? "Agregar unidades adicionales" : "Cantidad de Disfraz a registrar";
                const helper = isEditing
                  ? "Se crearán N unidades hermanas con el mismo Nombre, Categoría, Talla, Género y Ubicación. Cada una tendrá su propio SKU y QR independiente. Déjalo en 0 si no deseas crear unidades adicionales."
                  : "Se generará un SKU y QR independiente por cada unidad. Cada una podrá alquilarse, lavarse y darse de baja por separado.";
                return (
                  <div className="rounded-lg border bg-muted/30 p-3">
                    <Label htmlFor="cantidad" className="text-sm">{label}</Label>
                    <div className="flex items-center gap-2 mt-1.5">
                      <Button type="button" variant="outline" size="icon" className="h-9 w-9 shrink-0"
                        onClick={() => set("cantidad", Math.max(minCant, (form.cantidad ?? minCant) - 1))}
                        disabled={(form.cantidad ?? minCant) <= minCant}>−</Button>
                      <Input
                        id="cantidad"
                        type="number"
                        min={minCant}
                        max={50}
                        value={form.cantidad}
                        onChange={(e) => {
                          const n = parseInt(e.target.value || String(minCant), 10);
                          set("cantidad", Math.max(minCant, Math.min(50, isNaN(n) ? minCant : n)));
                        }}
                        className="h-9 w-20 text-center"
                      />
                      <Button type="button" variant="outline" size="icon" className="h-9 w-9 shrink-0"
                        onClick={() => set("cantidad", Math.min(50, (form.cantidad ?? minCant) + 1))}
                        disabled={(form.cantidad ?? minCant) >= 50}>+</Button>
                      <p className="text-xs text-muted-foreground ml-2">
                        {helper.includes("SKU") ? (
                          <>Se generará un <span className="font-medium">SKU y QR independiente</span> por cada unidad. Cada una podrá alquilarse, lavarse y darse de baja por separado.</>
                        ) : helper}
                      </p>
                    </div>
                  </div>
                );
              })()}
              {(() => {
                const isVest = form.categoria === "vestuario";
                const catFromDb = isVest ? catVestDb : catMunDb;
                const subFromDb = isVest ? subVestDb : subMunDb;
                const catOptions = catFromDb.length > 0 ? catFromDb : (isVest ? CATEGORIAS_VESTUARIO : CATEGORIAS_MUNECO);
                const subOptions = subFromDb.length > 0 ? subFromDb : (isVest ? SUBCATEGORIAS_VESTUARIO : SUBCATEGORIAS_MUNECO);
                const sortedCats = [...catOptions].sort((a, b) => a.localeCompare(b, "es"));
                return (
                  <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                    <div>
                      <Label>Disfraz *</Label>
                      <Select value={form.categoria} onValueChange={(v) => set("categoria", v)}>
                        <SelectTrigger><SelectValue /></SelectTrigger>
                        <SelectContent>{CATEGORIAS.map((c) => <SelectItem key={c.value} value={c.value}>{c.label}</SelectItem>)}</SelectContent>
                      </Select>
                    </div>
                    <div>
                      <Label>Categoría</Label>
                      <Select
                        value={form.categoria_vestuario || undefined}
                        onValueChange={(v) => set("categoria_vestuario", v)}
                        disabled={sortedCats.length === 0}
                      >
                        <SelectTrigger>
                          <SelectValue placeholder={sortedCats.length === 0 ? "Sin opciones disponibles" : "Seleccionar..."} />
                        </SelectTrigger>
                        <SelectContent>
                          {sortedCats.map((c) => (
                            <SelectItem key={c} value={c}>{c}</SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                    <div>
                      <Label>Subcategorías</Label>
                      <MultiSelect
                        summaryMode="count"
                        options={subOptions}
                        value={form.subcategorias}
                        onChange={(v) => set("subcategorias", v)}
                        placeholder={subOptions.length === 0 ? "Sin opciones disponibles" : "Seleccionar..."}
                        emptyText="Sin opciones disponibles"
                      />
                      {form.subcategorias.length > 0 && (
                        <div className="flex flex-wrap gap-1 mt-2">
                          {form.subcategorias.map((s) => (
                            <Badge key={s} variant="secondary" className="gap-1 pr-1 text-xs">
                              {s}
                              <button
                                type="button"
                                onClick={() => set("subcategorias", form.subcategorias.filter((v) => v !== s))}
                                className="ml-0.5 rounded-sm hover:bg-muted-foreground/20 p-0.5"
                                aria-label={`Quitar ${s}`}
                              >
                                <X className="h-3 w-3" />
                              </button>
                            </Badge>
                          ))}
                        </div>
                      )}
                      <SubcategoriaSuggestions
                        nombre={form.nombre}
                        categoria={form.categoria}
                        seleccionadas={form.subcategorias}
                        catalog={subOptions}
                        onAdd={(v) => {
                          sugeridasMostradas.current.add(v);
                          if (!form.subcategorias.includes(v)) {
                            set("subcategorias", [...form.subcategorias, v]);
                          }
                        }}
                        onShown={(vals) => vals.forEach((v) => sugeridasMostradas.current.add(v))}
                      />
                    </div>
                  </div>
                );
              })()}
              <div className="grid grid-cols-3 gap-4">
                <div>
                  <Label>Género *</Label>
                  <Select value={form.genero} onValueChange={(v) => set("genero", v)}>
                    <SelectTrigger><SelectValue /></SelectTrigger>
                    <SelectContent>{GENEROS.map((g) => <SelectItem key={g.value} value={g.value}>{g.label}</SelectItem>)}</SelectContent>
                  </Select>
                </div>
                <div>
                  <Label>Talla</Label>
                  <Select value={form.talla} onValueChange={(v) => set("talla", v)}>
                    <SelectTrigger><SelectValue placeholder="Seleccionar..." /></SelectTrigger>
                    <SelectContent>
                      {(() => {
                        const dbTallas = form.genero === "adulto" ? tallaAdultoDb : tallaNinoDb;
                        const tallas = dbTallas.length > 0 ? dbTallas : (TALLAS_POR_GENERO[form.genero] ?? []);
                        return tallas.map((t) => <SelectItem key={t} value={t}>{t}</SelectItem>);
                      })()}
                    </SelectContent>
                  </Select>
                </div>
                <div>
                  <Label>Temporada</Label>
                  <Select value={form.temporada} onValueChange={(v) => set("temporada", v)}>
                    <SelectTrigger><SelectValue placeholder="Seleccionar..." /></SelectTrigger>
                    <SelectContent>{(temporadasDb.length > 0 ? temporadasDb : TEMPORADAS).map((t) => <SelectItem key={t} value={t}>{t}</SelectItem>)}</SelectContent>
                  </Select>
                </div>
              </div>
              <div>
                <Label htmlFor="precio_alquiler">Precio de Alquiler (S/)</Label>
                <div className="relative">
                  <span className="absolute left-3 top-1/2 -translate-y-1/2 text-sm text-muted-foreground">S/</span>
                  <Input
                    id="precio_alquiler"
                    type="number"
                    min="0"
                    step="0.01"
                    placeholder="0.00"
                    className="pl-9 max-w-xs"
                    value={form.precio_alquiler}
                    onChange={(e) => set("precio_alquiler", e.target.value)}
                  />
                </div>
              </div>
            </div>
          )}

          {currentStep.key === "ubicacion" && (
            <div className="space-y-3">
              <div>
                <Label className="text-base font-medium">Ubicación {isEditing ? "actual" : "inicial"}</Label>
                <p className="text-sm text-muted-foreground mb-3">Selecciona el cuarto donde se guardará el disfraz.</p>
                {!isEditing && form.cantidad > 1 && (
                  <p className="text-xs text-primary bg-primary/5 border border-primary/20 rounded p-2 mb-3">
                    Las {form.cantidad} unidades se asignarán inicialmente a esta misma ubicación.
                  </p>
                )}
              </div>
              <UbicacionQuickSelect value={form.ubicacion_id} onChange={(id, path) => { set("ubicacion_id", id); set("ubicacion_path", path); }} />
            </div>
          )}

          {currentStep.key === "piezas" && (
            <div className="space-y-3">
              <div>
                <Label className="text-base font-medium">Piezas del disfraz</Label>
                <p className="text-sm text-muted-foreground mb-3">
                  {isEditing ? "Modifica, agrega o elimina piezas." : "Define las piezas que componen este disfraz."}
                </p>
                {!isEditing && form.cantidad > 1 && (
                  <p className="text-xs text-primary bg-primary/5 border border-primary/20 rounded p-2 mb-3">
                    Esta lista de piezas se duplicará para cada una de las {form.cantidad} unidades.
                  </p>
                )}
              </div>
              <PiezasBuilder piezas={form.piezas} onChange={(p) => set("piezas", p)} categoria={form.categoria} />
              {Object.entries(errors).filter(([k]) => k.startsWith("pieza_")).map(([k, v]) => (
                <p key={k} className="text-xs text-destructive">{v}</p>
              ))}
            </div>
          )}

          {currentStep.key === "condicion" && (
            <div className="space-y-4">
              <div>
                <Label className="text-base font-medium">Estado de alquiler</Label>
                <p className="text-sm text-muted-foreground mb-4">Estado operativo del disfraz.</p>
              </div>
              <RadioGroup value={form.estado_alquiler} onValueChange={(v) => set("estado_alquiler", v as DisfrazEstadoAlquiler)} className="grid grid-cols-2 gap-3">
                {ESTADOS_ALQUILER.map((e) => (
                  <label key={e.value} className={`flex items-center gap-3 p-4 rounded-lg border-2 cursor-pointer transition-colors ${form.estado_alquiler === e.value ? "border-primary bg-primary/5" : "border-border hover:border-muted-foreground/30"}`}>
                    <RadioGroupItem value={e.value} />
                    <span className="font-medium">{e.label}</span>
                  </label>
                ))}
              </RadioGroup>

              {/* Client selector when alquilado */}
              {form.estado_alquiler === "alquilado" && (
                <div className="mt-4 p-4 rounded-lg border-2 border-warning/30 bg-warning/5 space-y-3">
                  <Label className="text-sm font-semibold">Cliente para el alquiler *</Label>
                  <p className="text-xs text-muted-foreground">Selecciona el cliente al que se alquila este disfraz.</p>
                  <div className="relative">
                    <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                    <Input
                      placeholder="Buscar cliente por nombre o DNI..."
                      value={clienteSearch}
                      onChange={(e) => setClienteSearch(e.target.value)}
                      className="pl-10"
                    />
                  </div>
                  {clientes && clientes.length > 0 && (
                    <div className="border rounded-md max-h-36 overflow-y-auto divide-y">
                      {clientes.map((c) => (
                        <button
                          key={c.id}
                          type="button"
                          className={`w-full text-left px-3 py-2 text-sm hover:bg-muted transition-colors ${form.cliente_id === c.id ? "bg-primary/10 font-medium" : ""}`}
                          onClick={() => { set("cliente_id", c.id); setClienteSearch(c.nombre); }}
                        >
                          {c.nombre} {c.dni ? `(${c.dni})` : ""}
                        </button>
                      ))}
                    </div>
                  )}
                  {form.cliente_id && (
                    <p className="text-xs text-success font-medium">✓ Cliente seleccionado</p>
                  )}
                  {errors.cliente_id && <p className="text-xs text-destructive">{errors.cliente_id}</p>}
                </div>
              )}

              <div className="mt-6 p-4 rounded-lg bg-muted/50 space-y-2">
                <p className="text-sm font-medium">{isEditing ? "Resumen de cambios" : "Resumen del alta"}</p>
                <div className="grid grid-cols-2 gap-x-4 gap-y-1 text-sm">
                  <span className="text-muted-foreground">Nombre:</span>
                  <span className="font-medium truncate">{form.nombre || "—"}</span>
                  <span className="text-muted-foreground">Disfraz:</span>
                  <span>{CATEGORIAS.find((c) => c.value === form.categoria)?.label}</span>
                  {form.categoria === "vestuario" && form.categoria_vestuario && (
                    <>
                      <span className="text-muted-foreground">Categoría:</span>
                      <span>{form.categoria_vestuario}</span>
                    </>
                  )}
                  {form.categoria === "vestuario" && form.subcategorias.length > 0 && (
                    <>
                      <span className="text-muted-foreground">Subcategorías:</span>
                      <span className="truncate" title={form.subcategorias.join(", ")}>{form.subcategorias.join(", ")}</span>
                    </>
                  )}
                  {form.categoria !== "vestuario" && form.subcategoria && (
                    <>
                      <span className="text-muted-foreground">Subcategoría:</span>
                      <span>{form.subcategoria}</span>
                    </>
                  )}
                  <span className="text-muted-foreground">Género:</span>
                  <span>{GENEROS.find((g) => g.value === form.genero)?.label}</span>
                  {form.talla && (<><span className="text-muted-foreground">Talla:</span><span>{form.talla}</span></>)}
                  <span className="text-muted-foreground">Precio Alquiler:</span>
                  <span>{form.precio_alquiler ? `S/ ${parseFloat(form.precio_alquiler).toFixed(2)}` : "—"}</span>
                  <span className="text-muted-foreground">Ubicación:</span>
                  <span className="truncate">{form.ubicacion_path || "Sin asignar"}</span>
                  <span className="text-muted-foreground">Piezas:</span>
                  <span>{form.piezas.length} pieza{form.piezas.length !== 1 ? "s" : ""}</span>
                  <span className="text-muted-foreground">Estado:</span>
                  <Badge variant="secondary" className="w-fit">{ESTADOS_ALQUILER.find((e) => e.value === form.estado_alquiler)?.label}</Badge>
                </div>
                <p className="text-xs text-muted-foreground mt-2">
                  {isEditing
                    ? "Cambios registrados en auditoría automáticamente."
                    : "El SKU se generará automáticamente."}
                </p>
              </div>
            </div>
          )}
        </div>

        {/* Navigation */}
        <div className="flex items-center justify-between px-6 py-4 border-t">
          <Button type="button" variant="ghost" onClick={step === 0 ? onClose : prev} disabled={isPending}>
            {step === 0 ? "Cancelar" : (<><ChevronLeft className="h-4 w-4 mr-1" /> Anterior</>)}
          </Button>
          <div className="flex items-center gap-2">
            {isEditing && (
              <Button
                type="button"
                variant="secondary"
                size="sm"
                disabled={isPending || !form.nombre.trim()}
                onClick={handleSubmit}
              >
                {isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4 mr-1" />}
                Guardar
              </Button>
            )}
            <p className="text-xs text-muted-foreground">Paso {step + 1} de {FORM_STEPS.length}</p>
          </div>
          {step < FORM_STEPS.length - 1 ? (
            <Button type="button" onClick={next}>Siguiente <ChevronRight className="h-4 w-4 ml-1" /></Button>
          ) : (
            <Button onClick={handleSubmit} disabled={isPending}>
              {isPending ? (<><Loader2 className="h-4 w-4 mr-1 animate-spin" /> Guardando...</>) : (isEditing ? "Guardar Cambios" : "Registrar Disfraz")}
            </Button>
          )}
        </div>
      </DialogContent>
    </Dialog>

    {createdDisfraz && (
      <QRLabelPrint
        open={!!createdDisfraz}
        onClose={() => {
          setCreatedDisfraz(null);
          onClose();
          setForm(INITIAL);
          setStep(0);
        }}
        disfrazId={createdDisfraz.id}
        sku={createdDisfraz.sku}
        nombre={createdDisfraz.nombre}
        genero={GENEROS.find((g) => g.value === form.genero)?.label}
        talla={form.talla || undefined}
        cantidadPiezas={form.piezas.length}
      />
    )}

    {createdBatch && (
      <QRLabelPrint
        open={!!createdBatch}
        onClose={() => {
          setCreatedBatch(null);
          onClose();
          setForm(INITIAL);
          setStep(0);
        }}
        disfrazId={createdBatch[0].id}
        sku={createdBatch[0].sku}
        nombre={form.nombre}
        genero={GENEROS.find((g) => g.value === form.genero)?.label}
        talla={form.talla || undefined}
        cantidadPiezas={form.piezas.length}
        batch={createdBatch.map<BatchItem>((b) => ({ disfrazId: b.id, sku: b.sku }))}
      />
    )}
    </>
  );
}
