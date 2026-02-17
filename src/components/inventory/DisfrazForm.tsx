import { useState, useEffect } from "react";
import {
  Dialog, DialogContent, DialogHeader, DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from "@/components/ui/select";
import { Label } from "@/components/ui/label";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { Badge } from "@/components/ui/badge";
import {
  CATEGORIAS, GENEROS, CONDICIONES,
  useCreateDisfraz, useCreatePieza, useUpdateDisfraz,
  useUpdatePieza, useDeletePieza, usePiezas,
  type Disfraz, type DisfrazCondicion,
} from "@/hooks/useDisfraces";
import UbicacionTreeSelect from "./alta/UbicacionTreeSelect";
import PiezasBuilder, { createEmptyPieza, type PiezaDraft } from "./alta/PiezasBuilder";
import { ChevronLeft, ChevronRight, Loader2 } from "lucide-react";

const STEPS = [
  { key: "identificacion", label: "Identificación" },
  { key: "ubicacion", label: "Ubicación" },
  { key: "piezas", label: "Piezas" },
  { key: "condicion", label: "Condición" },
] as const;

interface FormData {
  nombre: string;
  categoria: string;
  subcategoria: string;
  genero: string;
  talla: string;
  temporada: string;
  ubicacion_id: string | null;
  ubicacion_path: string | null;
  piezas: PiezaDraft[];
  condicion_general: DisfrazCondicion;
}

const INITIAL: FormData = {
  nombre: "", categoria: "otros", subcategoria: "", genero: "unisex",
  talla: "", temporada: "", ubicacion_id: null, ubicacion_path: null,
  piezas: [], condicion_general: "nuevo",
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
  // Track original pieza IDs for diffing on edit
  const [originalPiezaIds, setOriginalPiezaIds] = useState<Set<string>>(new Set());

  const createMutation = useCreateDisfraz();
  const updateMutation = useUpdateDisfraz();
  const createPieza = useCreatePieza();
  const updatePieza = useUpdatePieza();
  const deletePieza = useDeletePieza();

  // Load existing piezas when editing
  const { data: existingPiezas } = usePiezas(isEditing && open ? disfraz!.id : null);

  // Reset form when dialog opens/closes or disfraz changes
  useEffect(() => {
    if (!open) return;

    if (isEditing && disfraz) {
      setForm({
        nombre: disfraz.nombre,
        categoria: disfraz.categoria,
        subcategoria: disfraz.subcategoria ?? "",
        genero: disfraz.genero,
        talla: disfraz.talla ?? "",
        temporada: disfraz.temporada ?? "",
        ubicacion_id: disfraz.ubicacion_id,
        ubicacion_path: disfraz.ubicaciones?.path ?? null,
        piezas: [], // will be populated by existingPiezas effect
        condicion_general: disfraz.condicion_general,
      });
    } else {
      setForm(INITIAL);
      setOriginalPiezaIds(new Set());
    }
    setStep(0);
    setErrors({});
  }, [open, disfraz?.id]);

  // Populate piezas when loaded for editing
  useEffect(() => {
    if (!isEditing || !existingPiezas || !open) return;
    const drafts: PiezaDraft[] = existingPiezas.map((p) => ({
      key: p.id, // use real ID as key for diffing
      nombre_pieza: p.nombre_pieza,
      estado_pieza: p.estado_pieza,
      observaciones: p.observaciones ?? "",
    }));
    setForm((prev) => ({ ...prev, piezas: drafts }));
    setOriginalPiezaIds(new Set(existingPiezas.map((p) => p.id)));
  }, [existingPiezas, open, isEditing]);

  const set = <K extends keyof FormData>(key: K, value: FormData[K]) => {
    setForm((prev) => ({ ...prev, [key]: value }));
    setErrors((prev) => {
      const next = { ...prev };
      delete next[key];
      return next;
    });
  };

  const validateStep = (): boolean => {
    const errs: Record<string, string> = {};
    if (step === 0) {
      if (!form.nombre.trim()) errs.nombre = "Nombre requerido";
    }
    if (step === 2) {
      form.piezas.forEach((p, i) => {
        if (!p.nombre_pieza.trim()) errs[`pieza_${i}`] = `Pieza ${i + 1}: nombre requerido`;
      });
    }
    setErrors(errs);
    return Object.keys(errs).length === 0;
  };

  const next = () => {
    if (validateStep()) setStep((s) => Math.min(s + 1, STEPS.length - 1));
  };
  const prev = () => setStep((s) => Math.max(s - 1, 0));

  const isPending = createMutation.isPending || updateMutation.isPending || createPieza.isPending || updatePieza.isPending || deletePieza.isPending;

  const handleSubmit = async () => {
    if (!validateStep()) return;

    const payload = {
      sku: "",
      nombre: form.nombre,
      categoria: form.categoria as any,
      genero: form.genero as any,
      condicion_general: form.condicion_general,
      subcategoria: form.subcategoria || null,
      talla: form.talla || null,
      temporada: form.temporada || null,
      ubicacion_id: form.ubicacion_id || null,
      descripcion: null,
      notas: null,
    };

    try {
      if (isEditing) {
        const disfrazId = disfraz!.id;
        await updateMutation.mutateAsync({ id: disfrazId, ...payload });

        // Diff piezas: determine creates, updates, and deletes
        const currentKeys = new Set(form.piezas.map((p) => p.key));

        // Delete removed piezas
        for (const origId of originalPiezaIds) {
          if (!currentKeys.has(origId)) {
            await deletePieza.mutateAsync({ id: origId, disfrazId });
          }
        }

        // Create or update piezas
        for (let i = 0; i < form.piezas.length; i++) {
          const p = form.piezas[i];
          if (!p.nombre_pieza.trim()) continue;

          if (originalPiezaIds.has(p.key)) {
            // Existing pieza - update
            const orig = existingPiezas?.find((ep) => ep.id === p.key);
            const changed =
              orig?.nombre_pieza !== p.nombre_pieza ||
              orig?.estado_pieza !== p.estado_pieza ||
              (orig?.observaciones ?? "") !== p.observaciones ||
              orig?.orden !== i;

            if (changed) {
              await updatePieza.mutateAsync({
                id: p.key,
                nombre_pieza: p.nombre_pieza,
                estado_pieza: p.estado_pieza,
                observaciones: p.observaciones || null,
                orden: i,
              });
            }
          } else {
            // New pieza - create
            await createPieza.mutateAsync({
              disfraz_id: disfrazId,
              nombre_pieza: p.nombre_pieza,
              estado_pieza: p.estado_pieza,
              observaciones: p.observaciones || null,
              orden: i,
            });
          }
        }
      } else {
        const created = await createMutation.mutateAsync(payload);
        // Create all piezas
        for (let i = 0; i < form.piezas.length; i++) {
          const p = form.piezas[i];
          if (!p.nombre_pieza.trim()) continue;
          await createPieza.mutateAsync({
            disfraz_id: created.id,
            nombre_pieza: p.nombre_pieza,
            estado_pieza: p.estado_pieza,
            observaciones: p.observaciones || null,
            orden: i,
          });
        }
      }
      onClose();
      setForm(INITIAL);
      setStep(0);
    } catch {
      // errors handled by mutation hooks
    }
  };

  const currentStep = STEPS[step];

  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto p-0">
        <DialogHeader className="px-6 pt-6 pb-0">
          <DialogTitle className="font-display text-xl">
            {isEditing ? "Editar Disfraz" : "Alta de Disfraz"}
          </DialogTitle>
          {isEditing && (
            <p className="text-xs text-muted-foreground">
              SKU: <span className="font-mono">{disfraz!.sku}</span> · Los cambios se registran en auditoría automáticamente
            </p>
          )}
        </DialogHeader>

        {/* Step indicator */}
        <div className="px-6 pt-3">
          <div className="flex items-center gap-1">
            {STEPS.map((s, i) => (
              <div key={s.key} className="flex items-center gap-1 flex-1">
                <button
                  type="button"
                  onClick={() => { if (i < step) setStep(i); }}
                  className={`flex items-center gap-1.5 text-xs font-medium px-2 py-1 rounded-full transition-colors ${
                    i === step
                      ? "bg-primary text-primary-foreground"
                      : i < step
                        ? "bg-primary/15 text-primary cursor-pointer"
                        : "bg-muted text-muted-foreground"
                  }`}
                >
                  <span className="w-5 h-5 rounded-full border flex items-center justify-center text-[10px] font-bold border-current">
                    {i + 1}
                  </span>
                  <span className="hidden sm:inline">{s.label}</span>
                </button>
                {i < STEPS.length - 1 && (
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
                <Input
                  id="nombre"
                  placeholder="Princesa Elsa Talla M"
                  value={form.nombre}
                  onChange={(e) => set("nombre", e.target.value)}
                  className={errors.nombre ? "border-destructive" : ""}
                />
                {errors.nombre && <p className="text-xs text-destructive mt-1">{errors.nombre}</p>}
              </div>
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <Label>Categoría *</Label>
                  <Select value={form.categoria} onValueChange={(v) => set("categoria", v)}>
                    <SelectTrigger><SelectValue /></SelectTrigger>
                    <SelectContent>
                      {CATEGORIAS.map((c) => <SelectItem key={c.value} value={c.value}>{c.label}</SelectItem>)}
                    </SelectContent>
                  </Select>
                </div>
                <div>
                  <Label>Subcategoría</Label>
                  <Input
                    placeholder="Superhéroe, Princesa..."
                    value={form.subcategoria}
                    onChange={(e) => set("subcategoria", e.target.value)}
                  />
                </div>
              </div>
              <div className="grid grid-cols-3 gap-4">
                <div>
                  <Label>Género *</Label>
                  <Select value={form.genero} onValueChange={(v) => set("genero", v)}>
                    <SelectTrigger><SelectValue /></SelectTrigger>
                    <SelectContent>
                      {GENEROS.map((g) => <SelectItem key={g.value} value={g.value}>{g.label}</SelectItem>)}
                    </SelectContent>
                  </Select>
                </div>
                <div>
                  <Label>Talla</Label>
                  <Input
                    placeholder="M, L, 4-6 años..."
                    value={form.talla}
                    onChange={(e) => set("talla", e.target.value)}
                  />
                </div>
                <div>
                  <Label>Temporada</Label>
                  <Input
                    placeholder="Halloween, Navidad..."
                    value={form.temporada}
                    onChange={(e) => set("temporada", e.target.value)}
                  />
                </div>
              </div>
            </div>
          )}

          {currentStep.key === "ubicacion" && (
            <div className="space-y-3">
              <div>
                <Label className="text-base font-medium">Ubicación {isEditing ? "actual" : "inicial"}</Label>
                <p className="text-sm text-muted-foreground mb-3">
                  Selecciona el cuarto donde se guardará el disfraz. Solo puedes elegir ubicaciones de tipo "Cuarto".
                </p>
              </div>
              <UbicacionTreeSelect
                value={form.ubicacion_id}
                onChange={(id, path) => {
                  set("ubicacion_id", id);
                  set("ubicacion_path", path);
                }}
              />
            </div>
          )}

          {currentStep.key === "piezas" && (
            <div className="space-y-3">
              <div>
                <Label className="text-base font-medium">Piezas del disfraz</Label>
                <p className="text-sm text-muted-foreground mb-3">
                  {isEditing
                    ? "Modifica, agrega o elimina piezas. Los cambios en piezas recalculan el estado general automáticamente."
                    : "Define las piezas que componen este disfraz. El estado general se calculará automáticamente."}
                </p>
              </div>
              <PiezasBuilder
                piezas={form.piezas}
                onChange={(p) => set("piezas", p)}
              />
              {Object.entries(errors)
                .filter(([k]) => k.startsWith("pieza_"))
                .map(([k, v]) => (
                  <p key={k} className="text-xs text-destructive">{v}</p>
                ))}
            </div>
          )}

          {currentStep.key === "condicion" && (
            <div className="space-y-4">
              <div>
                <Label className="text-base font-medium">Condición general del disfraz</Label>
                <p className="text-sm text-muted-foreground mb-4">
                  Indica el estado físico general del disfraz.
                </p>
              </div>
              <RadioGroup
                value={form.condicion_general}
                onValueChange={(v) => set("condicion_general", v as DisfrazCondicion)}
                className="grid grid-cols-2 gap-3"
              >
                {CONDICIONES.map((c) => (
                  <label
                    key={c.value}
                    className={`flex items-center gap-3 p-4 rounded-lg border-2 cursor-pointer transition-colors ${
                      form.condicion_general === c.value
                        ? "border-primary bg-primary/5"
                        : "border-border hover:border-muted-foreground/30"
                    }`}
                  >
                    <RadioGroupItem value={c.value} />
                    <span className="font-medium">{c.label}</span>
                  </label>
                ))}
              </RadioGroup>

              {/* Summary */}
              <div className="mt-6 p-4 rounded-lg bg-muted/50 space-y-2">
                <p className="text-sm font-medium">{isEditing ? "Resumen de cambios" : "Resumen del alta"}</p>
                <div className="grid grid-cols-2 gap-x-4 gap-y-1 text-sm">
                  <span className="text-muted-foreground">Nombre:</span>
                  <span className="font-medium truncate">{form.nombre || "—"}</span>
                  <span className="text-muted-foreground">Categoría:</span>
                  <span>{CATEGORIAS.find((c) => c.value === form.categoria)?.label}</span>
                  <span className="text-muted-foreground">Género:</span>
                  <span>{GENEROS.find((g) => g.value === form.genero)?.label}</span>
                  {form.talla && (
                    <>
                      <span className="text-muted-foreground">Talla:</span>
                      <span>{form.talla}</span>
                    </>
                  )}
                  <span className="text-muted-foreground">Ubicación:</span>
                  <span className="truncate">{form.ubicacion_path || "Sin asignar"}</span>
                  <span className="text-muted-foreground">Piezas:</span>
                  <span>{form.piezas.length} pieza{form.piezas.length !== 1 ? "s" : ""}</span>
                  <span className="text-muted-foreground">Condición:</span>
                  <Badge variant="secondary" className="w-fit">
                    {CONDICIONES.find((c) => c.value === form.condicion_general)?.label}
                  </Badge>
                </div>
                {isEditing && (
                  <p className="text-xs text-muted-foreground mt-2">
                    Todos los cambios quedan registrados en el historial de auditoría con antes/después.
                  </p>
                )}
                {!isEditing && (
                  <p className="text-xs text-muted-foreground mt-2">
                    El SKU se generará automáticamente. El estado general se calculará según las piezas.
                  </p>
                )}
              </div>
            </div>
          )}
        </div>

        {/* Navigation */}
        <div className="flex items-center justify-between px-6 py-4 border-t">
          <Button
            type="button"
            variant="ghost"
            onClick={step === 0 ? onClose : prev}
            disabled={isPending}
          >
            {step === 0 ? "Cancelar" : (
              <><ChevronLeft className="h-4 w-4 mr-1" /> Anterior</>
            )}
          </Button>

          <p className="text-xs text-muted-foreground">
            Paso {step + 1} de {STEPS.length}
          </p>

          {step < STEPS.length - 1 ? (
            <Button type="button" onClick={next}>
              Siguiente <ChevronRight className="h-4 w-4 ml-1" />
            </Button>
          ) : (
            <Button onClick={handleSubmit} disabled={isPending}>
              {isPending ? (
                <><Loader2 className="h-4 w-4 mr-1 animate-spin" /> Guardando...</>
              ) : (
                isEditing ? "Guardar Cambios" : "Registrar Disfraz"
              )}
            </Button>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
