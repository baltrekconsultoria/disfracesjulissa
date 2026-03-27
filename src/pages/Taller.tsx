import { useState } from "react";
import { usePermissions } from "@/hooks/usePermissions";
import AppLayout from "@/components/layout/AppLayout";
import {
  useTaller, useCreateOrdenTaller, useCompletarTaller, useIniciarTaller,
  TALLER_ESTADOS, TALLER_TIPOS_TRABAJO, TALLER_ORIGENES,
  type OrdenTallerEstado, type OrdenTallerTipoTrabajo, type OrdenTallerOrigen, type OrdenTaller,
} from "@/hooks/useTaller";
import { type OrdenPrioridad, PRIORIDADES } from "@/lib/prioridad";
import PrioridadBadge from "@/components/inventory/PrioridadBadge";
import { extractDisfrazIdFromScan, fetchDisfrazById } from "@/hooks/useScannerInput";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { useDisfraces, usePiezas } from "@/hooks/useDisfraces";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { Plus, Wrench, Play, Sparkles, Package, Search, X } from "lucide-react";
import { format, differenceInDays } from "date-fns";
import { es } from "date-fns/locale";

const ESTADO_COLORS: Record<string, string> = {
  pendiente: "bg-warning/10 text-warning border-warning/20",
  en_reparacion: "bg-info/10 text-info border-info/20",
  completado: "bg-success/10 text-success border-success/20",
};

function DetalleOrdenTallerDialog({ orden, onClose, canWrite }: { orden: OrdenTaller; onClose: () => void; canWrite: boolean }) {
  const iniciar = useIniciarTaller();
  const completar = useCompletarTaller();
  const [comentarios, setComentarios] = useState(orden.comentarios || "");
  const [costo, setCosto] = useState(orden.costo?.toString() || "");

  const handleIniciar = async () => {
    await iniciar.mutateAsync(orden.id);
    onClose();
  };

  const handleCompletar = async (destino: "lavanderia" | "inventario") => {
    await completar.mutateAsync({
      id: orden.id,
      disfrazId: orden.disfraz_id,
      piezaId: orden.pieza_id,
      comentarios,
      costo: costo ? parseFloat(costo) : null,
      destino,
      prioridad: orden.prioridad,
      sku: orden.disfraces?.sku || "",
      tipoTrabajo: TALLER_TIPOS_TRABAJO.find(t => t.value === orden.tipo_trabajo)?.label || orden.tipo_trabajo,
    });
    onClose();
  };

  return (
    <div className="space-y-5">
      {/* Costume info */}
      <div className="rounded-lg border bg-muted/30 p-3 space-y-1">
        <p className="text-sm font-semibold">{orden.disfraces?.sku} — {orden.disfraces?.nombre}</p>
        <div className="flex items-center gap-2 flex-wrap">
          <Badge variant="outline" className={ESTADO_COLORS[orden.estado] || ""}>
            {TALLER_ESTADOS.find(e => e.value === orden.estado)?.label}
          </Badge>
          <PrioridadBadge prioridad={orden.prioridad as OrdenPrioridad} />
          <Badge variant="secondary">
            {TALLER_TIPOS_TRABAJO.find(t => t.value === orden.tipo_trabajo)?.label}
          </Badge>
          <Badge variant="outline">
            Origen: {TALLER_ORIGENES.find(o => o.value === orden.origen)?.label}
          </Badge>
        </div>
        {orden.piezas?.nombre_pieza && (
          <p className="text-xs text-muted-foreground">🔧 Pieza: {orden.piezas.nombre_pieza}</p>
        )}
        {orden.costo && (
          <p className="text-xs text-muted-foreground">💰 Costo: S/ {orden.costo}</p>
        )}
      </div>

      {/* Comentarios de Recepción (read-only) */}
      {orden.comentarios_recepcion && (
        <div className="rounded-lg border-l-4 border-l-orange-500 bg-muted/50 p-3">
          <p className="text-xs font-semibold text-muted-foreground mb-1">📋 Comentarios de Recepción</p>
          <p className="text-sm whitespace-pre-wrap">{orden.comentarios_recepcion}</p>
        </div>
      )}

      {/* Comentarios de Lavandería (read-only) */}
      {orden.comentarios_lavanderia && (
        <div className="rounded-lg border-l-4 border-l-green-500 bg-muted/50 p-3">
          <p className="text-xs font-semibold text-muted-foreground mb-1">🧼 Comentarios de Lavandería</p>
          <p className="text-sm whitespace-pre-wrap">{orden.comentarios_lavanderia}</p>
        </div>
      )}

      {/* PENDIENTE */}
      {orden.estado === "pendiente" && canWrite && (
        <div className="flex flex-col items-center gap-3 py-4">
          <p className="text-sm text-muted-foreground">Esta orden está pendiente de reparación.</p>
          <Button onClick={handleIniciar} disabled={iniciar.isPending} className="w-full">
            <Play className="h-4 w-4 mr-2" />
            {iniciar.isPending ? "Iniciando..." : "Iniciar Reparación"}
          </Button>
        </div>
      )}

      {/* EN_REPARACION */}
      {orden.estado === "en_reparacion" && canWrite && (
        <>
          <div>
            <Label>Comentarios de reparación</Label>
            <Textarea
              value={comentarios}
              onChange={(e) => setComentarios(e.target.value)}
              placeholder="Describir el trabajo realizado..."
              className="mt-1"
            />
          </div>

          <div>
            <Label>Costo de reparación (S/) — opcional</Label>
            <Input
              type="number"
              step="0.01"
              min="0"
              value={costo}
              onChange={(e) => setCosto(e.target.value)}
              placeholder="0.00"
              className="mt-1"
            />
          </div>

          <div className="flex gap-3 pt-2">
            <Button
              className="flex-1"
              variant="default"
              onClick={() => handleCompletar("lavanderia")}
              disabled={completar.isPending}
            >
              <Sparkles className="h-4 w-4 mr-2" />
              Enviar a Lavandería
            </Button>
            <Button
              className="flex-1"
              variant="secondary"
              onClick={() => handleCompletar("inventario")}
              disabled={completar.isPending}
            >
              <Package className="h-4 w-4 mr-2" />
              Finalizar → Inventario
            </Button>
          </div>
          <p className="text-xs text-muted-foreground text-center">
            Regla: todo disfraz debe pasar por lavandería al menos una vez antes de volver al inventario.
          </p>
        </>
      )}
    </div>
  );
}

export default function Taller() {
  const { hasPermission } = usePermissions();
  const canWrite = hasPermission("taller", "write");
  const [page, setPage] = useState(0);
  const [estadoFilter, setEstadoFilter] = useState<OrdenTallerEstado | "">("");
  const [openNew, setOpenNew] = useState(false);
  const [selectedOrden, setSelectedOrden] = useState<OrdenTaller | null>(null);
  const [scanFilter, setScanFilter] = useState("");
  const [scanInput, setScanInput] = useState("");
  const [scanLabel, setScanLabel] = useState("");

  const { data, isLoading } = useTaller({ page, pageSize: 20, estado: estadoFilter, disfrazId: scanFilter || undefined });
  const createOrden = useCreateOrdenTaller();

  const [form, setForm] = useState({
    disfraz_id: "", pieza_id: "", fecha_ingreso: new Date().toISOString().slice(0, 16),
    tipo_trabajo: "otro" as OrdenTallerTipoTrabajo, comentarios: "", costo: "", origen: "inspeccion" as OrdenTallerOrigen, prioridad: "media" as OrdenPrioridad,
  });
  const [disfrazSearch, setDisfrazSearch] = useState("");
  const { data: disfrazResults } = useDisfraces({ page: 0, pageSize: 10, search: disfrazSearch, soloActivos: true });
  const { data: piezas } = usePiezas(form.disfraz_id || null);

  const handleSubmit = async () => {
    if (!form.disfraz_id) return;
    await createOrden.mutateAsync({
      disfraz_id: form.disfraz_id,
      pieza_id: form.pieza_id || null,
      fecha_ingreso: form.fecha_ingreso ? new Date(form.fecha_ingreso).toISOString() : undefined,
      tipo_trabajo: form.tipo_trabajo,
      comentarios: form.comentarios || null,
      costo: form.costo ? parseFloat(form.costo) : null,
      origen: form.origen,
      prioridad: form.prioridad,
    });
    setOpenNew(false);
    setForm({ disfraz_id: "", pieza_id: "", fecha_ingreso: new Date().toISOString().slice(0, 16), tipo_trabajo: "otro", comentarios: "", costo: "", origen: "inspeccion", prioridad: "media" });
    setDisfrazSearch("");
  };

  const totalPages = Math.ceil((data?.count ?? 0) / 20);

  return (
    <AppLayout>
      <div className="space-y-6">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-3">
            <Wrench className="h-6 w-6 text-primary" />
            <h1 className="text-2xl font-bold">Taller</h1>
          </div>
          {canWrite && (
            <Dialog open={openNew} onOpenChange={setOpenNew}>
              <DialogTrigger asChild>
                <Button><Plus className="h-4 w-4 mr-2" />Enviar a Taller</Button>
              </DialogTrigger>
              <DialogContent className="max-w-lg">
                <DialogHeader><DialogTitle>Enviar a Taller</DialogTitle></DialogHeader>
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
                              setForm({ ...form, disfraz_id: disfraz.id, pieza_id: "" });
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
                            setForm({ ...form, disfraz_id: disfraz.id, pieza_id: "" });
                            setDisfrazSearch(`${disfraz.sku} - ${disfraz.nombre}`);
                          } else {
                            toast.error("Disfraz no encontrado.");
                          }
                        } else if (disfrazResults?.data && disfrazResults.data.length === 1) {
                          const d = disfrazResults.data[0];
                          setForm({ ...form, disfraz_id: d.id, pieza_id: "" });
                          setDisfrazSearch(`${d.sku} - ${d.nombre}`);
                        }
                      }}
                    />
                    {disfrazResults?.data && disfrazResults.data.length > 0 && disfrazSearch && (
                      <div className="border rounded-md mt-1 max-h-32 overflow-y-auto">
                        {disfrazResults.data.map((d) => (
                          <button key={d.id} className="w-full text-left px-3 py-2 hover:bg-muted text-sm" onClick={() => { setForm({ ...form, disfraz_id: d.id, pieza_id: "" }); setDisfrazSearch(`${d.sku} - ${d.nombre}`); }}>
                            {d.sku} — {d.nombre}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                  {form.disfraz_id && piezas && piezas.length > 0 && (
                    <div>
                      <Label>Pieza (opcional)</Label>
                      <Select value={form.pieza_id || "none"} onValueChange={(v) => setForm({ ...form, pieza_id: v === "none" ? "" : v })}>
                        <SelectTrigger><SelectValue placeholder="Seleccionar pieza" /></SelectTrigger>
                        <SelectContent>
                          <SelectItem value="none">Sin pieza específica</SelectItem>
                          {piezas.map((p) => <SelectItem key={p.id} value={p.id}>{p.nombre_pieza} ({p.estado_pieza})</SelectItem>)}
                        </SelectContent>
                      </Select>
                    </div>
                  )}
                  <div>
                    <Label>Fecha de Ingreso</Label>
                    <Input type="datetime-local" value={form.fecha_ingreso} onChange={(e) => setForm({ ...form, fecha_ingreso: e.target.value })} />
                  </div>
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <Label>Tipo de Trabajo</Label>
                      <Select value={form.tipo_trabajo} onValueChange={(v) => setForm({ ...form, tipo_trabajo: v as OrdenTallerTipoTrabajo })}>
                        <SelectTrigger><SelectValue /></SelectTrigger>
                        <SelectContent>
                          {TALLER_TIPOS_TRABAJO.map((t) => <SelectItem key={t.value} value={t.value}>{t.label}</SelectItem>)}
                        </SelectContent>
                      </Select>
                    </div>
                    <div>
                      <Label>Origen</Label>
                      <Select value={form.origen} onValueChange={(v) => setForm({ ...form, origen: v as OrdenTallerOrigen })}>
                        <SelectTrigger><SelectValue /></SelectTrigger>
                        <SelectContent>
                          {TALLER_ORIGENES.map((o) => <SelectItem key={o.value} value={o.value}>{o.label}</SelectItem>)}
                        </SelectContent>
                      </Select>
                    </div>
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
                    <Label>Costo (S/) — opcional</Label>
                    <Input type="number" value={form.costo} onChange={(e) => setForm({ ...form, costo: e.target.value })} />
                  </div>
                  <div>
                    <Label>Comentarios / Descripción de Imperfección</Label>
                    <Textarea value={form.comentarios} onChange={(e) => setForm({ ...form, comentarios: e.target.value })} placeholder="Describir la imperfección y el trabajo a realizar..." />
                  </div>
                  <Button className="w-full" onClick={handleSubmit} disabled={!form.disfraz_id || createOrden.isPending}>
                    {createOrden.isPending ? "Enviando..." : "Enviar a Taller"}
                  </Button>
                </div>
              </DialogContent>
            </Dialog>
          )}
        </div>

        <div className="flex gap-3 flex-wrap">
          <Select value={estadoFilter || "all"} onValueChange={(v) => { setEstadoFilter(v === "all" ? "" : v as OrdenTallerEstado); setPage(0); }}>
            <SelectTrigger className="w-48"><SelectValue placeholder="Filtrar por estado" /></SelectTrigger>
            <SelectContent>
              <SelectItem value="all">Todos</SelectItem>
              {TALLER_ESTADOS.map((e) => <SelectItem key={e.value} value={e.value}>{e.label}</SelectItem>)}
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
                <TableHead>Pieza</TableHead>
                <TableHead>Tipo</TableHead>
                <TableHead>Prioridad</TableHead>
                <TableHead>Estado</TableHead>
                <TableHead>Días</TableHead>
                <TableHead>Comentarios</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {isLoading ? (
                <TableRow><TableCell colSpan={8} className="text-center py-8 text-muted-foreground">Cargando...</TableCell></TableRow>
              ) : data?.data.length === 0 ? (
                <TableRow><TableCell colSpan={8} className="text-center py-8 text-muted-foreground">Sin órdenes de taller</TableCell></TableRow>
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
                      <TableCell className="font-medium text-sm">{o.disfraces?.sku} — {o.disfraces?.nombre}</TableCell>
                      <TableCell className="text-sm">{o.piezas?.nombre_pieza || "—"}</TableCell>
                      <TableCell className="text-sm">{TALLER_TIPOS_TRABAJO.find((t) => t.value === o.tipo_trabajo)?.label}</TableCell>
                      <TableCell><PrioridadBadge prioridad={o.prioridad as OrdenPrioridad} /></TableCell>
                      <TableCell>
                        <Badge variant="outline" className={ESTADO_COLORS[o.estado] || ""}>{TALLER_ESTADOS.find((e) => e.value === o.estado)?.label}</Badge>
                      </TableCell>
                      <TableCell className="text-sm font-medium">{dias}d</TableCell>
                      <TableCell className="text-sm max-w-[180px] truncate">{o.comentarios || "—"}</TableCell>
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
            <DialogHeader><DialogTitle>Detalle de Orden de Taller</DialogTitle></DialogHeader>
            {selectedOrden && (
              <DetalleOrdenTallerDialog orden={selectedOrden} onClose={() => setSelectedOrden(null)} canWrite={canWrite} />
            )}
          </DialogContent>
        </Dialog>
      </div>
    </AppLayout>
  );
}
