import { useMemo, useState, useRef, useEffect } from "react";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import { Badge } from "@/components/ui/badge";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Checkbox } from "@/components/ui/checkbox";
import { ArrowRight, Trash2, AlertTriangle, Package, Search, ScanLine, FolderTree, Loader2 } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useUbicaciones } from "@/hooks/useUbicaciones";
import { getAlmacenesRaiz, findAlmacenRoot } from "@/lib/almacenes";
import { extractDisfrazIdFromScan } from "@/hooks/useScannerInput";
import CameraScanButton from "@/components/scanner/CameraScanButton";
import { useCrearTransferencia, type TransferenciaPrioridad } from "@/hooks/useTransferencias";
import { useDebounce } from "@/hooks/useDebounce";
import { toast } from "sonner";
import { format } from "date-fns";

interface Props {
  open: boolean;
  onClose: () => void;
}

interface CartItem {
  id: string;
  sku: string;
  nombre: string;
  talla: string | null;
  ubicacion_id: string | null;
  ubicacion_path: string | null;
  estado_alquiler: string;
}

export default function TransferenciaWizard({ open, onClose }: Props) {
  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [origenId, setOrigenId] = useState("");
  const [destinoId, setDestinoId] = useState("");
  const [prioridad, setPrioridad] = useState<TransferenciaPrioridad>("media");
  const [fechaLimite, setFechaLimite] = useState(
    format(new Date(Date.now() + 2 * 86400000), "yyyy-MM-dd")
  );
  const [motivo, setMotivo] = useState("");
  const [cart, setCart] = useState<CartItem[]>([]);

  const { data: ubicaciones = [] } = useUbicaciones();
  const almacenes = useMemo(() => getAlmacenesRaiz(ubicaciones), [ubicaciones]);
  const crearM = useCrearTransferencia();

  const reset = () => {
    setStep(1);
    setOrigenId("");
    setDestinoId("");
    setPrioridad("media");
    setMotivo("");
    setCart([]);
  };

  useEffect(() => {
    if (!open) reset();
  }, [open]);

  const addItem = (it: CartItem) => {
    setCart((prev) => {
      if (prev.some((p) => p.id === it.id)) return prev;
      // Validate origen
      const root = findAlmacenRoot(ubicaciones, it.ubicacion_id);
      if (root?.id !== origenId) {
        toast.error(`${it.sku}: no pertenece al almacén origen`);
        return prev;
      }
      if (["alquilado", "reservado"].includes(it.estado_alquiler)) {
        toast.error(`${it.sku}: tiene alquiler vigente — usa el módulo Traslados`);
        return prev;
      }
      toast.success(`+ ${it.sku}`);
      return [...prev, it];
    });
  };

  const removeItem = (id: string) =>
    setCart((prev) => prev.filter((p) => p.id !== id));

  const canNext1 = origenId && destinoId && origenId !== destinoId && fechaLimite;
  const canSubmit = cart.length > 0;

  const submit = async () => {
    await crearM.mutateAsync({
      almacen_origen_id: origenId,
      almacen_destino_id: destinoId,
      fecha_limite: new Date(fechaLimite).toISOString(),
      prioridad,
      motivo: motivo.trim().toUpperCase() || null,
      items: cart.map((c) => ({
        disfraz_id: c.id,
        ubicacion_origen_id: c.ubicacion_id,
      })),
    });
    onClose();
  };

  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-5xl max-h-[90vh] overflow-hidden flex flex-col">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Package className="h-5 w-5 text-primary" />
            Nueva transferencia
            <Badge variant="outline" className="ml-2">Paso {step} de 3</Badge>
          </DialogTitle>
        </DialogHeader>

        {/* PASO 1 */}
        {step === 1 && (
          <div className="space-y-4 py-2">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <Label>Almacén origen *</Label>
                <Select value={origenId} onValueChange={setOrigenId}>
                  <SelectTrigger><SelectValue placeholder="Selecciona…" /></SelectTrigger>
                  <SelectContent>
                    {almacenes.map((a) => (
                      <SelectItem key={a.id} value={a.id} disabled={a.id === destinoId}>
                        {a.nombre}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div>
                <Label>Almacén destino *</Label>
                <Select value={destinoId} onValueChange={setDestinoId}>
                  <SelectTrigger><SelectValue placeholder="Selecciona…" /></SelectTrigger>
                  <SelectContent>
                    {almacenes.map((a) => (
                      <SelectItem key={a.id} value={a.id} disabled={a.id === origenId}>
                        {a.nombre}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div>
                <Label>Prioridad</Label>
                <Select value={prioridad} onValueChange={(v) => setPrioridad(v as any)}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="alta">Alta</SelectItem>
                    <SelectItem value="media">Media</SelectItem>
                    <SelectItem value="baja">Baja</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div>
                <Label>Fecha límite *</Label>
                <Input
                  type="date"
                  value={fechaLimite}
                  onChange={(e) => setFechaLimite(e.target.value)}
                  min={format(new Date(), "yyyy-MM-dd")}
                />
              </div>
              <div className="md:col-span-2">
                <Label>Motivo (opcional)</Label>
                <Textarea
                  value={motivo}
                  onChange={(e) => setMotivo(e.target.value.toUpperCase())}
                  placeholder="EJ: REUBICACIÓN DE INVENTARIO POR TEMPORADA"
                  className="h-20"
                  maxLength={500}
                />
              </div>
            </div>
          </div>
        )}

        {/* PASO 2 — Builder */}
        {step === 2 && (
          <div className="flex-1 overflow-hidden grid grid-cols-1 lg:grid-cols-[1fr_320px] gap-4">
            <div className="overflow-hidden flex flex-col">
              <BuilderTabs
                origenId={origenId}
                origenNombre={almacenes.find((a) => a.id === origenId)?.nombre ?? ""}
                onAdd={addItem}
                cart={cart}
              />
            </div>
            <CartoSidebar cart={cart} onRemove={removeItem} />
          </div>
        )}

        {/* PASO 3 — Revisión */}
        {step === 3 && (
          <div className="space-y-3 overflow-auto">
            <Alert>
              <AlertDescription>
                Estás por crear una transferencia con <b>{cart.length}</b> disfraz(ces) de{" "}
                <b>{almacenes.find((a) => a.id === origenId)?.nombre}</b> a{" "}
                <b>{almacenes.find((a) => a.id === destinoId)?.nombre}</b>.
              </AlertDescription>
            </Alert>
            <div className="border rounded-md max-h-80 overflow-auto">
              <table className="w-full text-sm">
                <thead className="bg-muted/50 sticky top-0">
                  <tr>
                    <th className="text-left p-2">SKU</th>
                    <th className="text-left p-2">Nombre</th>
                    <th className="text-left p-2">Talla</th>
                    <th className="text-left p-2">Ubicación origen</th>
                  </tr>
                </thead>
                <tbody>
                  {cart.map((c) => (
                    <tr key={c.id} className="border-t">
                      <td className="p-2 font-mono text-xs">{c.sku}</td>
                      <td className="p-2">{c.nombre}</td>
                      <td className="p-2">{c.talla ?? "—"}</td>
                      <td className="p-2 text-xs text-muted-foreground">{c.ubicacion_path ?? "—"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        <DialogFooter className="flex-row justify-between gap-2 pt-2 border-t mt-2">
          <Button variant="outline" onClick={onClose}>Cancelar</Button>
          <div className="flex gap-2">
            {step > 1 && (
              <Button variant="outline" onClick={() => setStep((s) => (s - 1) as any)}>
                Atrás
              </Button>
            )}
            {step === 1 && (
              <Button onClick={() => setStep(2)} disabled={!canNext1}>
                Siguiente
              </Button>
            )}
            {step === 2 && (
              <Button onClick={() => setStep(3)} disabled={cart.length === 0}>
                Revisar ({cart.length})
              </Button>
            )}
            {step === 3 && (
              <Button onClick={submit} disabled={!canSubmit || crearM.isPending}>
                {crearM.isPending ? "Creando…" : "Crear transferencia"}
              </Button>
            )}
          </div>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

// ============================================================
// Cart sidebar
// ============================================================
function CartoSidebar({ cart, onRemove }: { cart: CartItem[]; onRemove: (id: string) => void }) {
  return (
    <div className="border rounded-md flex flex-col bg-muted/20 overflow-hidden">
      <div className="p-3 border-b bg-background flex items-center justify-between">
        <div>
          <p className="text-xs uppercase text-muted-foreground">Carrito</p>
          <p className="text-2xl font-bold tabular-nums">{cart.length}</p>
        </div>
        <Package className="h-6 w-6 text-primary" />
      </div>
      <ScrollArea className="flex-1 max-h-[55vh]">
        <div className="p-2 space-y-1">
          {cart.length === 0 && (
            <p className="text-xs text-muted-foreground text-center py-8">
              Aún no hay disfraces en el lote.
            </p>
          )}
          {cart.map((c) => (
            <div
              key={c.id}
              className="flex items-center gap-2 p-2 rounded-md bg-background border text-xs"
            >
              <div className="flex-1 min-w-0">
                <p className="font-mono text-[11px] text-muted-foreground">{c.sku}</p>
                <p className="font-medium truncate">{c.nombre}</p>
                {c.talla && <p className="text-[10px] text-muted-foreground">Talla: {c.talla}</p>}
              </div>
              <Button
                variant="ghost"
                size="icon"
                className="h-7 w-7 text-destructive shrink-0"
                onClick={() => onRemove(c.id)}
              >
                <Trash2 className="h-3.5 w-3.5" />
              </Button>
            </div>
          ))}
        </div>
      </ScrollArea>
    </div>
  );
}

// ============================================================
// Builder Tabs: Scan / Search / Location
// ============================================================
function BuilderTabs({
  origenId,
  origenNombre,
  onAdd,
  cart,
}: {
  origenId: string;
  origenNombre: string;
  onAdd: (it: CartItem) => void;
  cart: CartItem[];
}) {
  const cartIds = useMemo(() => new Set(cart.map((c) => c.id)), [cart]);

  return (
    <Tabs defaultValue="scan" className="flex-1 flex flex-col overflow-hidden">
      <TabsList className="self-start">
        <TabsTrigger value="scan"><ScanLine className="h-3.5 w-3.5 mr-1" />Escaneo QR</TabsTrigger>
        <TabsTrigger value="search"><Search className="h-3.5 w-3.5 mr-1" />Buscar</TabsTrigger>
        <TabsTrigger value="location"><FolderTree className="h-3.5 w-3.5 mr-1" />Por ubicación</TabsTrigger>
      </TabsList>
      <TabsContent value="scan" className="flex-1 overflow-auto">
        <ScanMode origenId={origenId} onAdd={onAdd} cartIds={cartIds} />
      </TabsContent>
      <TabsContent value="search" className="flex-1 overflow-auto">
        <SearchMode origenNombre={origenNombre} onAdd={onAdd} cartIds={cartIds} />
      </TabsContent>
      <TabsContent value="location" className="flex-1 overflow-auto">
        <LocationMode origenId={origenId} origenNombre={origenNombre} onAdd={onAdd} cartIds={cartIds} />
      </TabsContent>
    </Tabs>
  );
}

// ============================================================
// SCAN MODE
// ============================================================
function ScanMode({
  origenId,
  onAdd,
  cartIds,
}: {
  origenId: string;
  onAdd: (it: CartItem) => void;
  cartIds: Set<string>;
}) {
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  const resolve = async (raw: string) => {
    const id = extractDisfrazIdFromScan(raw);
    setLoading(true);
    let disfrazId = id;
    let data: any = null;
    if (!id) {
      // Try SKU lookup
      const { data: bySku } = await supabase
        .from("disfraces")
        .select("id, sku, nombre, talla, ubicacion_id, estado_alquiler, ubicaciones(path)")
        .ilike("sku", raw.trim())
        .maybeSingle();
      data = bySku;
      disfrazId = (bySku as any)?.id ?? null;
    } else {
      const { data: byId } = await supabase
        .from("disfraces")
        .select("id, sku, nombre, talla, ubicacion_id, estado_alquiler, ubicaciones(path)")
        .eq("id", id)
        .maybeSingle();
      data = byId;
    }
    setLoading(false);
    if (!data) {
      toast.error("Disfraz no encontrado");
      return;
    }
    if (cartIds.has(data.id)) {
      toast.info(`${data.sku} ya está en el carrito`);
      return;
    }
    onAdd({
      id: data.id,
      sku: data.sku,
      nombre: data.nombre,
      talla: data.talla,
      ubicacion_id: data.ubicacion_id,
      ubicacion_path: (data.ubicaciones as any)?.path ?? null,
      estado_alquiler: data.estado_alquiler,
    });
    setInput("");
    inputRef.current?.focus();
  };

  return (
    <div className="space-y-3 p-1">
      <Alert>
        <AlertDescription className="text-xs">
          Escanea con un lector HID (cursor en el campo) o usa el ícono de cámara.
          Cada disfraz escaneado se agrega al carrito.
        </AlertDescription>
      </Alert>
      <div className="flex gap-2">
        <Input
          ref={inputRef}
          autoFocus
          value={input}
          onChange={(e) => setInput(e.target.value)}
          placeholder="Escanea QR o escribe SKU (DJ-000123)…"
          onKeyDown={(e) => {
            if ((e.key === "Enter" || e.key === "Tab") && input.trim()) {
              e.preventDefault();
              resolve(input.trim());
            }
          }}
        />
        <CameraScanButton onScan={(raw) => resolve(raw)} />
      </div>
      {loading && (
        <p className="text-xs text-muted-foreground flex items-center gap-2">
          <Loader2 className="h-3 w-3 animate-spin" /> Resolviendo…
        </p>
      )}
    </div>
  );
}

// ============================================================
// SEARCH MODE — paginated inventory filtered by almacén origen
// ============================================================
function SearchMode({
  origenId,
  onAdd,
  cartIds,
}: {
  origenId: string;
  onAdd: (it: CartItem) => void;
  cartIds: Set<string>;
}) {
  const [search, setSearch] = useState("");
  const debounced = useDebounce(search, 300);
  const [results, setResults] = useState<any[]>([]);
  const [loading, setLoading] = useState(false);
  const { data: ubicaciones = [] } = useUbicaciones();

  // Compute all ubicaciones that descend from origenId
  const ubicacionIdsBajoOrigen = useMemo(() => {
    if (!origenId) return [];
    const byParent = new Map<string | null, typeof ubicaciones>();
    ubicaciones.forEach((u) => {
      const arr = byParent.get(u.parent_id) ?? [];
      arr.push(u);
      byParent.set(u.parent_id, arr);
    });
    const ids: string[] = [];
    const walk = (id: string) => {
      ids.push(id);
      (byParent.get(id) ?? []).forEach((c) => walk(c.id));
    };
    walk(origenId);
    return ids;
  }, [ubicaciones, origenId]);

  useEffect(() => {
    if (!origenId) return;
    let cancelled = false;
    setLoading(true);
    const run = async () => {
      let q = supabase
        .from("disfraces")
        .select("id, sku, nombre, talla, ubicacion_id, estado_alquiler, ubicaciones(path)")
        .eq("activo", true)
        .in("ubicacion_id", ubicacionIdsBajoOrigen)
        .not("estado_alquiler", "in", "(alquilado,reservado,de_baja)")
        .order("sku")
        .limit(50);
      if (debounced.trim().length >= 2) {
        const term = debounced.trim();
        q = q.or(`sku.ilike.%${term}%,nombre.ilike.%${term}%`);
      }
      const { data } = await q;
      if (!cancelled) {
        setResults((data ?? []) as any[]);
        setLoading(false);
      }
    };
    run();
    return () => {
      cancelled = true;
    };
  }, [debounced, origenId, ubicacionIdsBajoOrigen]);

  return (
    <div className="space-y-2 p-1">
      <Input
        value={search}
        onChange={(e) => setSearch(e.target.value)}
        placeholder="Buscar por SKU o nombre dentro del almacén origen…"
      />
      <p className="text-xs text-muted-foreground">
        {loading ? "Buscando…" : `${results.length} resultado(s) — máx 50`}
      </p>
      <div className="border rounded-md max-h-[50vh] overflow-auto">
        <table className="w-full text-sm">
          <thead className="bg-muted/50 sticky top-0">
            <tr>
              <th className="w-10 p-2"></th>
              <th className="text-left p-2">SKU</th>
              <th className="text-left p-2">Nombre</th>
              <th className="text-left p-2">Talla</th>
              <th className="text-left p-2">Ubicación</th>
            </tr>
          </thead>
          <tbody>
            {results.map((d) => {
              const inCart = cartIds.has(d.id);
              return (
                <tr key={d.id} className="border-t hover:bg-accent/30">
                  <td className="p-2">
                    <Checkbox
                      checked={inCart}
                      disabled={inCart}
                      onCheckedChange={() => {
                        if (!inCart)
                          onAdd({
                            id: d.id,
                            sku: d.sku,
                            nombre: d.nombre,
                            talla: d.talla,
                            ubicacion_id: d.ubicacion_id,
                            ubicacion_path: (d.ubicaciones as any)?.path ?? null,
                            estado_alquiler: d.estado_alquiler,
                          });
                      }}
                    />
                  </td>
                  <td className="p-2 font-mono text-xs">{d.sku}</td>
                  <td className="p-2">{d.nombre}</td>
                  <td className="p-2">{d.talla ?? "—"}</td>
                  <td className="p-2 text-xs text-muted-foreground truncate max-w-xs">
                    {(d.ubicaciones as any)?.path ?? "—"}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      {results.length > 0 && (
        <Button
          variant="secondary"
          size="sm"
          onClick={() => {
            results.forEach((d) => {
              if (!cartIds.has(d.id)) {
                onAdd({
                  id: d.id,
                  sku: d.sku,
                  nombre: d.nombre,
                  talla: d.talla,
                  ubicacion_id: d.ubicacion_id,
                  ubicacion_path: (d.ubicaciones as any)?.path ?? null,
                  estado_alquiler: d.estado_alquiler,
                });
              }
            });
          }}
        >
          + Agregar todos los visibles
        </Button>
      )}
    </div>
  );
}

// ============================================================
// LOCATION MODE — pick a location node, add all disfraces under it
// ============================================================
function LocationMode({
  origenId,
  onAdd,
  cartIds,
}: {
  origenId: string;
  onAdd: (it: CartItem) => void;
  cartIds: Set<string>;
}) {
  const { data: ubicaciones = [] } = useUbicaciones();
  const [selected, setSelected] = useState("");
  const [preview, setPreview] = useState<any[]>([]);
  const [loading, setLoading] = useState(false);

  const opciones = useMemo(() => {
    if (!origenId) return [];
    const byParent = new Map<string | null, typeof ubicaciones>();
    ubicaciones.forEach((u) => {
      const arr = byParent.get(u.parent_id) ?? [];
      arr.push(u);
      byParent.set(u.parent_id, arr);
    });
    const list: { id: string; path: string }[] = [];
    const walk = (id: string) => {
      const node = ubicaciones.find((x) => x.id === id);
      if (!node) return;
      if ((node as any).es_sistema) return;
      if (node.tipo !== "almacen") list.push({ id: node.id, path: node.path });
      (byParent.get(id) ?? []).forEach((c) => walk(c.id));
    };
    walk(origenId);
    return list.sort((a, b) => a.path.localeCompare(b.path));
  }, [ubicaciones, origenId]);

  useEffect(() => {
    if (!selected) {
      setPreview([]);
      return;
    }
    const descendants = (() => {
      const byParent = new Map<string | null, typeof ubicaciones>();
      ubicaciones.forEach((u) => {
        const arr = byParent.get(u.parent_id) ?? [];
        arr.push(u);
        byParent.set(u.parent_id, arr);
      });
      const ids: string[] = [];
      const walk = (id: string) => {
        ids.push(id);
        (byParent.get(id) ?? []).forEach((c) => walk(c.id));
      };
      walk(selected);
      return ids;
    })();
    setLoading(true);
    supabase
      .from("disfraces")
      .select("id, sku, nombre, talla, ubicacion_id, estado_alquiler, ubicaciones(path)")
      .eq("activo", true)
      .in("ubicacion_id", descendants)
      .not("estado_alquiler", "in", "(alquilado,reservado,de_baja)")
      .order("sku")
      .then(({ data }) => {
        setPreview((data ?? []) as any[]);
        setLoading(false);
      });
  }, [selected, ubicaciones]);

  return (
    <div className="space-y-3 p-1">
      <div>
        <Label>Ubicación dentro del almacén origen</Label>
        <Select value={selected} onValueChange={setSelected}>
          <SelectTrigger><SelectValue placeholder="Selecciona ubicación…" /></SelectTrigger>
          <SelectContent className="max-h-72">
            {opciones.map((o) => (
              <SelectItem key={o.id} value={o.id}>{o.path}</SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
      {selected && (
        <>
          <Alert>
            <AlertTriangle className="h-4 w-4" />
            <AlertDescription className="text-xs">
              {loading
                ? "Calculando…"
                : `Se encontraron ${preview.length} disfraces transferibles bajo esta ubicación (excluye alquilados/reservados/baja).`}
            </AlertDescription>
          </Alert>
          <Button
            disabled={preview.length === 0 || loading}
            onClick={() => {
              let added = 0;
              preview.forEach((d) => {
                if (!cartIds.has(d.id)) {
                  onAdd({
                    id: d.id,
                    sku: d.sku,
                    nombre: d.nombre,
                    talla: d.talla,
                    ubicacion_id: d.ubicacion_id,
                    ubicacion_path: (d.ubicaciones as any)?.path ?? null,
                    estado_alquiler: d.estado_alquiler,
                  });
                  added++;
                }
              });
              toast.success(`Agregados ${added} disfraces`);
            }}
          >
            + Agregar los {preview.length} al carrito
          </Button>
          <div className="border rounded-md max-h-72 overflow-auto">
            <table className="w-full text-xs">
              <thead className="bg-muted/50 sticky top-0">
                <tr>
                  <th className="text-left p-2">SKU</th>
                  <th className="text-left p-2">Nombre</th>
                  <th className="text-left p-2">Talla</th>
                </tr>
              </thead>
              <tbody>
                {preview.map((d) => (
                  <tr key={d.id} className="border-t">
                    <td className="p-2 font-mono">{d.sku}</td>
                    <td className="p-2">{d.nombre}</td>
                    <td className="p-2">{d.talla ?? "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </div>
  );
}
