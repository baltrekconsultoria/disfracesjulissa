import { useState, useMemo } from "react";
import { usePermissions } from "@/hooks/usePermissions";
import AppLayout from "@/components/layout/AppLayout";
import {
  useLavanderia, useCreateOrdenLavanderia, useCompletarLavanderia, useIniciarLavado,
  usePiezasByDisfraz, LAVANDERIA_ESTADOS,
  type OrdenLavanderiaEstado, type PiezaEstado,
  type OrdenTallerTipoTrabajo, type OrdenLavanderia,
} from "@/hooks/useLavanderia";
import { type OrdenPrioridad, PRIORIDADES } from "@/lib/prioridad";
import PrioridadBadge from "@/components/inventory/PrioridadBadge";
import { extractDisfrazIdFromScan, fetchDisfrazById } from "@/hooks/useScannerInput";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { useDisfraces } from "@/hooks/useDisfraces";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { Plus, Sparkles, Package, Wrench, Play, Search, X } from "lucide-react";
import { format, differenceInDays } from "date-fns";
import { es } from "date-fns/locale";

const ESTADO_COLORS: Record<string, string> = {
  pendiente: "bg-warning/10 text-warning border-warning/20",
  en_proceso: "bg-info/10 text-info border-info/20",
  completado: "bg-success/10 text-success border-success/20",
};

const PIEZA_ESTADO_OPTIONS: { value: PiezaEstado; label: string }[] = [
  { value: "ok", label: "OK ✓" },
  { value: "dañado", label: "Dañado ⚠" },
  { value: "perdido", label: "Perdido ✕" },
];

const TIPO_TRABAJO_OPTIONS: { value: OrdenTallerTipoTrabajo; label: string }[] = [
  { value: "ajuste_talla", label: "Ajuste de talla" },
  { value: "aplicacion_accesorios", label: "Aplicación de accesorios" },
  { value: "cambio_botones", label: "Cambio de botones" },
  { value: "cambio_cierre", label: "Cambio de cierre" },
  { value: "cambio_relleno", label: "Cambio de relleno" },
  { value: "corte", label: "Corte" },
  { value: "costura", label: "Costura" },
  { value: "decoracion", label: "Decoración" },
  { value: "parche", label: "Parche" },
  { value: "pegado", label: "Pegado" },
  { value: "reforzado", label: "Reforzado" },
  { value: "reemplazo_piezas", label: "Reemplazo de piezas" },
  { value: "reparacion", label: "Reparación" },
  { value: "reparacion_espuma", label: "Reparación de espuma" },
  { value: "otro", label: "Otros" },
];

function DetalleOrdenDialog({ orden, onClose, canWrite }: { orden: OrdenLavanderia; onClose: () => void; canWrite: boolean }) {
  const { data: piezas, isLoading: loadingPiezas } = usePiezasByDisfraz(orden.disfraz_id);
  const iniciarLavado = useIniciarLavado();
  const completar = useCompletarLavanderia();

  const [piezasState, setPiezasState] = useState<Record<string, PiezaEstado>>({});
  const [comentarios, setComentarios] = useState(orden.comentarios || "");
  const [tipoTrabajo, setTipoTrabajo] = useState<OrdenTallerTipoTrabajo>("otro");

  const currentPiezas = piezas || [];
  const getPiezaEstado = (p: any): PiezaEstado => piezasState[p.id] ?? p.estado_pieza;

  const allOk = currentPiezas.length > 0 && currentPiezas.every(p => getPiezaEstado(p) === "ok");
  const hasDamaged = currentPiezas.some(p => {
    const est = getPiezaEstado(p);
    return est === "dañado" || est === "perdido";
  });

  const handleIniciar = async () => {
    await iniciarLavado.mutateAsync(orden.id);
    onClose();
  };

  const handleFinalizar = async (destino: "inventario" | "taller") => {
    const piezasActualizadas = currentPiezas.map(p => ({
      id: p.id,
      estado_pieza: getPiezaEstado(p),
    }));
    await completar.mutateAsync({
      id: orden.id,
      disfrazId: orden.disfraz_id,
      destino,
      piezasActualizadas,
      comentarios,
      tipoTrabajo: destino === "taller" ? tipoTrabajo : undefined,
      comentariosRecepcion: orden.comentarios_recepcion,
      prioridad: orden.prioridad as OrdenPrioridad,
    });
    onClose();
  };

  return (
    <div className="space-y-5">
      {/* Costume info */}
      <div className="rounded-lg border bg-muted/30 p-3 space-y-1">
        <p className="text-sm font-semibold">{orden.disfraces?.sku} — {orden.disfraces?.nombre}</p>
        <div className="flex items-center gap-2">
          <Badge variant="outline" className={ESTADO_COLORS[orden.estado] || ""}>
            {LAVANDERIA_ESTADOS.find(e => e.value === orden.estado)?.label}
          </Badge>
          <PrioridadBadge prioridad={orden.prioridad as OrdenPrioridad} />
        </div>
      </div>

      {/* Reingreso desde taller indicator */}
      {orden.origen === "taller" && (
        <div className="rounded-lg border-l-4 border-l-destructive bg-destructive/5 p-3">
          <p className="text-xs font-semibold text-destructive mb-1">🔧 Proviene de Taller</p>
          <p className="text-sm whitespace-pre-wrap">{orden.comentarios}</p>
        </div>
      )}

      {/* Comentarios de Recepción (read-only) */}
      {orden.comentarios_recepcion && (
        <div className="rounded-lg border-l-4 border-l-orange-500 bg-muted/50 p-3">
          <p className="text-xs font-semibold text-muted-foreground mb-1">📋 Comentarios de Recepción</p>
          <p className="text-sm whitespace-pre-wrap">{orden.comentarios_recepcion}</p>
        </div>
      )}

      {/* PENDIENTE: show "Iniciar Lavado" button */}
      {orden.estado === "pendiente" && canWrite && (
        <div className="flex flex-col items-center gap-3 py-4">
          <p className="text-sm text-muted-foreground">Este disfraz está en cola de lavado.</p>
          <Button onClick={handleIniciar} disabled={iniciarLavado.isPending} className="w-full">
            <Play className="h-4 w-4 mr-2" />
            {iniciarLavado.isPending ? "Iniciando..." : "Iniciar Lavado"}
          </Button>
        </div>
      )}

      {/* EN_PROCESO: show inspection + finalize */}
      {orden.estado === "en_proceso" && canWrite && (
        <>
          {/* Piezas inspection */}
          <div>
            <Label className="text-sm font-semibold">Inspección de Piezas</Label>
            {loadingPiezas ? (
              <p className="text-sm text-muted-foreground mt-2">Cargando piezas...</p>
            ) : currentPiezas.length === 0 ? (
              <p className="text-sm text-muted-foreground mt-2">Sin piezas registradas</p>
            ) : (
              <div className="mt-2 space-y-2">
                {currentPiezas.map((p) => (
                  <div key={p.id} className="flex items-center justify-between gap-3 rounded-md border p-2.5">
                    <span className="text-sm font-medium flex-1">{p.nombre_pieza}</span>
                    <Select
                      value={getPiezaEstado(p)}
                      onValueChange={(v) => setPiezasState(prev => ({ ...prev, [p.id]: v as PiezaEstado }))}
                    >
                      <SelectTrigger className="w-36 h-8 text-xs">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {PIEZA_ESTADO_OPTIONS.map(opt => (
                          <SelectItem key={opt.value} value={opt.value}>{opt.label}</SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Comments */}
          <div>
            <Label>Comentarios post-lavado</Label>
            <Textarea
              value={comentarios}
              onChange={(e) => setComentarios(e.target.value)}
              placeholder="Estado general, observaciones..."
              className="mt-1"
            />
          </div>

          {/* Tipo trabajo (only if damaged) */}
          {hasDamaged && (
            <div>
              <Label>Tipo de trabajo (taller)</Label>
              <Select value={tipoTrabajo} onValueChange={(v) => setTipoTrabajo(v as OrdenTallerTipoTrabajo)}>
                <SelectTrigger className="mt-1"><SelectValue /></SelectTrigger>
                <SelectContent>
                  {TIPO_TRABAJO_OPTIONS.map(opt => (
                    <SelectItem key={opt.value} value={opt.value}>{opt.label}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          )}

          {/* Actions */}
          <div className="flex gap-3 pt-2">
            <Button
              className="flex-1"
              variant="default"
              onClick={() => handleFinalizar("inventario")}
              disabled={completar.isPending || (!allOk && currentPiezas.length > 0)}
            >
              <Package className="h-4 w-4 mr-2" />
              Finalizar → Inventario
            </Button>
            <Button
              className="flex-1"
              variant="destructive"
              onClick={() => handleFinalizar("taller")}
              disabled={completar.isPending || !hasDamaged}
            >
              <Wrench className="h-4 w-4 mr-2" />
              Enviar a Taller
            </Button>
          </div>
          {currentPiezas.length > 0 && !allOk && !hasDamaged && (
            <p className="text-xs text-muted-foreground text-center">Revisa el estado de las piezas antes de continuar</p>
          )}
        </>
      )}
    </div>
  );
}

export default function Lavanderia() {
  const { hasPermission } = usePermissions();
  const canWrite = hasPermission("lavanderia", "write");
  const [page, setPage] = useState(0);
  const [estadoFilter, setEstadoFilter] = useState<OrdenLavanderiaEstado | "">("");
  const [openNew, setOpenNew] = useState(false);
  const [selectedOrden, setSelectedOrden] = useState<OrdenLavanderia | null>(null);
  const [scanFilter, setScanFilter] = useState("");
  const [scanInput, setScanInput] = useState("");
  const [scanLabel, setScanLabel] = useState("");

  const { data, isLoading } = useLavanderia({ page, pageSize: 20, estado: estadoFilter, disfrazId: scanFilter || undefined });
  const createOrden = useCreateOrdenLavanderia();

  // Calculate reingreso counts per disfraz_id
  const reingresoCounts = useMemo(() => {
    if (!data?.data) return {};
    const counts: Record<string, number> = {};
    for (const o of data.data) {
      if (o.origen === "taller") {
        counts[o.disfraz_id] = (counts[o.disfraz_id] || 0) + 1;
      }
    }
    return counts;
  }, [data?.data]);

  const [form, setForm] = useState({ disfraz_id: "", fecha_ingreso: new Date().toISOString().slice(0, 16), prioridad: "media" as OrdenPrioridad, tipo_lavado: "", comentarios: "" });
  const [disfrazSearch, setDisfrazSearch] = useState("");
  const { data: disfrazResults } = useDisfraces({ page: 0, pageSize: 10, search: disfrazSearch, soloActivos: true });

  const handleSubmit = async () => {
    if (!form.disfraz_id) return;
    await createOrden.mutateAsync({
      disfraz_id: form.disfraz_id,
      fecha_ingreso: form.fecha_ingreso ? new Date(form.fecha_ingreso).toISOString() : undefined,
      prioridad: form.prioridad,
      tipo_lavado: form.tipo_lavado || null,
      comentarios: form.comentarios || null,
    });
    setOpenNew(false);
    setForm({ disfraz_id: "", fecha_ingreso: new Date().toISOString().slice(0, 16), prioridad: "media", tipo_lavado: "", comentarios: "" });
    setDisfrazSearch("");
  };

  const totalPages = Math.ceil((data?.count ?? 0) / 20);

  return (
    <AppLayout>
      <div className="space-y-6">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-3">
            <Sparkles className="h-6 w-6 text-primary" />
            <h1 className="text-2xl font-bold">Lavandería</h1>
          </div>
          {canWrite && (
            <Dialog open={openNew} onOpenChange={setOpenNew}>
              <DialogTrigger asChild>
                <Button variant="outline"><Plus className="h-4 w-4 mr-2" />Enviar a Lavandería</Button>
              </DialogTrigger>
            <DialogContent>
              <DialogHeader><DialogTitle>Enviar a Lavandería (manual)</DialogTitle></DialogHeader>
              <div className="space-y-4">
                <div>
                  <Label>Disfraz</Label>
                  <Input
                    placeholder="Escanee QR o busque por SKU..."
                    value={disfrazSearch}
                    onChange={(e) => {
                      const v = e.target.value;
                      setDisfrazSearch(v);
                      const scannedId = extractDisfrazIdFromScan(v);
                      if (scannedId) {
                        setTimeout(async () => {
                          const disfraz = await fetchDisfrazById(scannedId);
                          if (disfraz) {
                            setForm({ ...form, disfraz_id: disfraz.id });
                            setDisfrazSearch(`${disfraz.sku} - ${disfraz.nombre}`);
                          } else {
                            toast.error("Disfraz no encontrado.");
                          }
                        }, 200);
                      }
                    }}
                    onKeyDown={async (e) => {
                      if (e.key !== "Enter") return;
                      e.preventDefault();
                      const scannedId = extractDisfrazIdFromScan(disfrazSearch);
                      if (scannedId) {
                        const disfraz = await fetchDisfrazById(scannedId);
                        if (disfraz) {
                          setForm({ ...form, disfraz_id: disfraz.id });
                          setDisfrazSearch(`${disfraz.sku} - ${disfraz.nombre}`);
                        } else {
                          toast.error("Disfraz no encontrado.");
                        }
                      } else if (disfrazResults?.data && disfrazResults.data.length === 1) {
                        const d = disfrazResults.data[0];
                        setForm({ ...form, disfraz_id: d.id });
                        setDisfrazSearch(`${d.sku} - ${d.nombre}`);
                      }
                    }}
                  />
                  {disfrazResults?.data && disfrazResults.data.length > 0 && disfrazSearch && (
                    <div className="border rounded-md mt-1 max-h-32 overflow-y-auto">
                      {disfrazResults.data.map((d) => (
                        <button key={d.id} className="w-full text-left px-3 py-2 hover:bg-muted text-sm" onClick={() => { setForm({ ...form, disfraz_id: d.id }); setDisfrazSearch(`${d.sku} - ${d.nombre}`); }}>
                          {d.sku} — {d.nombre}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
                <div>
                  <Label>Fecha de Ingreso</Label>
                  <Input type="datetime-local" value={form.fecha_ingreso} onChange={(e) => setForm({ ...form, fecha_ingreso: e.target.value })} />
                </div>
                <div>
                  <Label>Prioridad</Label>
                  <Select value={form.prioridad} onValueChange={(v) => setForm({ ...form, prioridad: v as OrdenPrioridad })}>
                    <SelectTrigger><SelectValue /></SelectTrigger>
                    <SelectContent>
                      {PRIORIDADES.map((p) => (
                        <SelectItem key={p.value} value={p.value}>{p.label}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <div>
                  <Label>Tipo de Lavado</Label>
                  <Input value={form.tipo_lavado} onChange={(e) => setForm({ ...form, tipo_lavado: e.target.value })} placeholder="Ej: lavado seco, planchado..." />
                </div>
                <div>
                  <Label>Comentarios / Imperfecciones</Label>
                  <Textarea value={form.comentarios} onChange={(e) => setForm({ ...form, comentarios: e.target.value })} placeholder="Describir imperfecciones detectadas..." />
                </div>
                <Button className="w-full" onClick={handleSubmit} disabled={!form.disfraz_id || createOrden.isPending}>
                  {createOrden.isPending ? "Enviando..." : "Enviar a Lavandería"}
                </Button>
              </div>
            </DialogContent>
          </Dialog>
          )}
        </div>

        <div className="flex gap-3 flex-wrap">
          <Select value={estadoFilter || "all"} onValueChange={(v) => { setEstadoFilter(v === "all" ? "" : v as OrdenLavanderiaEstado); setPage(0); }}>
            <SelectTrigger className="w-48"><SelectValue placeholder="Filtrar por estado" /></SelectTrigger>
            <SelectContent>
              <SelectItem value="all">Todos</SelectItem>
              {LAVANDERIA_ESTADOS.map((e) => <SelectItem key={e.value} value={e.value}>{e.label}</SelectItem>)}
            </SelectContent>
          </Select>
          <div className="relative flex-1 min-w-[220px] max-w-sm">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
            <Input
              className="pl-9 pr-9"
              placeholder="Escanear QR o buscar SKU..."
              value={scanInput}
              autoFocus
              onChange={(e) => {
                const v = e.target.value;
                setScanInput(v);
                const scannedId = extractDisfrazIdFromScan(v);
                if (scannedId) {
                  setTimeout(async () => {
                    const disfraz = await fetchDisfrazById(scannedId);
                    if (disfraz) {
                      setScanFilter(disfraz.id);
                      setScanLabel(`${disfraz.sku} — ${disfraz.nombre}`);
                      setScanInput("");
                      setPage(0);
                    } else {
                      toast.error("Disfraz no encontrado");
                    }
                  }, 200);
                }
              }}
              onKeyDown={async (e) => {
                if (e.key !== "Enter" || !scanInput.trim()) return;
                e.preventDefault();
                const scannedId = extractDisfrazIdFromScan(scanInput);
                if (scannedId) {
                  const disfraz = await fetchDisfrazById(scannedId);
                  if (disfraz) {
                    setScanFilter(disfraz.id);
                    setScanLabel(`${disfraz.sku} — ${disfraz.nombre}`);
                    setScanInput("");
                    setPage(0);
                  } else {
                    toast.error("Disfraz no encontrado");
                  }
                } else {
                  const { data: results } = await supabase
                    .from("disfraces")
                    .select("id, sku, nombre")
                    .ilike("sku", `%${scanInput.trim()}%`)
                    .limit(1);
                  if (results && results.length > 0) {
                    setScanFilter(results[0].id);
                    setScanLabel(`${results[0].sku} — ${results[0].nombre}`);
                    setScanInput("");
                    setPage(0);
                  } else {
                    toast.error("SKU no encontrado");
                  }
                }
              }}
            />
            {scanFilter && (
              <button className="absolute right-2 top-1/2 -translate-y-1/2" onClick={() => { setScanFilter(""); setScanLabel(""); setScanInput(""); }}>
                <X className="h-4 w-4 text-muted-foreground hover:text-foreground" />
              </button>
            )}
          </div>
          {scanFilter && (
            <Badge variant="secondary" className="h-10 px-3 flex items-center gap-2 text-sm">
              {scanLabel}
              <button onClick={() => { setScanFilter(""); setScanLabel(""); setScanInput(""); }}>
                <X className="h-3 w-3" />
              </button>
            </Badge>
          )}
        </div>

        <div className="border rounded-lg">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Fecha Ingreso</TableHead>
                <TableHead>Disfraz</TableHead>
                <TableHead>Estado</TableHead>
                <TableHead>Prioridad</TableHead>
                <TableHead>Días</TableHead>
                <TableHead>Comentarios</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {isLoading ? (
                <TableRow><TableCell colSpan={6} className="text-center py-8 text-muted-foreground">Cargando...</TableCell></TableRow>
              ) : data?.data.length === 0 ? (
                <TableRow><TableCell colSpan={6} className="text-center py-8 text-muted-foreground">Sin órdenes de lavandería</TableCell></TableRow>
              ) : (
                data?.data.map((o) => {
                  const dias = o.fecha_salida_real
                    ? differenceInDays(new Date(o.fecha_salida_real), new Date(o.fecha_ingreso))
                    : differenceInDays(new Date(), new Date(o.fecha_ingreso));
                  return (
                    <TableRow
                      key={o.id}
                      className={o.estado !== "completado" ? "cursor-pointer hover:bg-muted/50" : ""}
                      onClick={() => { if (o.estado !== "completado") setSelectedOrden(o); }}
                    >
                      <TableCell className="text-sm">{format(new Date(o.fecha_ingreso), "dd/MM/yy HH:mm", { locale: es })}</TableCell>
                      <TableCell className="font-medium text-sm">
                        {o.disfraces?.sku} — {o.disfraces?.nombre}
                        {o.origen === "taller" && (
                          <Badge variant="destructive" className="ml-2 text-[10px] px-1.5 py-0">
                            🔧 Reingreso{(reingresoCounts[o.disfraz_id] || 0) > 1 ? ` x${reingresoCounts[o.disfraz_id]}` : ""}
                          </Badge>
                        )}
                      </TableCell>
                      <TableCell>
                        <Badge variant="outline" className={ESTADO_COLORS[o.estado] || ""}>{LAVANDERIA_ESTADOS.find((e) => e.value === o.estado)?.label}</Badge>
                      </TableCell>
                      <TableCell>
                        <PrioridadBadge prioridad={o.prioridad as OrdenPrioridad} />
                      </TableCell>
                      <TableCell className="text-sm font-medium">{dias}d</TableCell>
                      <TableCell className="text-sm max-w-[200px] truncate">{o.comentarios || "—"}</TableCell>
                    </TableRow>
                  );
                })
              )}
            </TableBody>
          </Table>
        </div>

        {totalPages > 1 && (
          <div className="flex justify-center gap-2">
            <Button variant="outline" size="sm" disabled={page === 0} onClick={() => setPage(page - 1)}>Anterior</Button>
            <span className="text-sm text-muted-foreground py-2">Página {page + 1} de {totalPages}</span>
            <Button variant="outline" size="sm" disabled={page >= totalPages - 1} onClick={() => setPage(page + 1)}>Siguiente</Button>
          </div>
        )}

        {/* Detail modal */}
        <Dialog open={!!selectedOrden} onOpenChange={(open) => { if (!open) setSelectedOrden(null); }}>
          <DialogContent className="max-w-lg">
            <DialogHeader><DialogTitle>Detalle de Orden de Lavandería</DialogTitle></DialogHeader>
            {selectedOrden && (
              <DetalleOrdenDialog orden={selectedOrden} onClose={() => setSelectedOrden(null)} canWrite={canWrite} />
            )}
          </DialogContent>
        </Dialog>
      </div>
    </AppLayout>
  );
}
