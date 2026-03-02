import { useState } from "react";
import AppLayout from "@/components/layout/AppLayout";
import { useMovimientos, useCreateMovimiento, MOVIMIENTO_TIPOS, type MovimientoTipo } from "@/hooks/useMovimientos";
import { useDisfraces } from "@/hooks/useDisfraces";
import { useUbicaciones } from "@/hooks/useUbicaciones";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { Plus, Truck } from "lucide-react";
import { format } from "date-fns";
import { es } from "date-fns/locale";

const BADGE_COLORS: Record<string, string> = {
  entrada: "bg-success/10 text-success border-success/20",
  salida: "bg-destructive/10 text-destructive border-destructive/20",
  transferencia: "bg-info/10 text-info border-info/20",
  envio_lavanderia: "bg-warning/10 text-warning border-warning/20",
  retorno_lavanderia: "bg-success/10 text-success border-success/20",
  envio_taller: "bg-warning/10 text-warning border-warning/20",
  retorno_taller: "bg-success/10 text-success border-success/20",
};

export default function Movimientos() {
  const [page, setPage] = useState(0);
  const [tipoFilter, setTipoFilter] = useState<MovimientoTipo | "">("");
  const [open, setOpen] = useState(false);

  const { data, isLoading } = useMovimientos({ page, pageSize: 20, tipo: tipoFilter });
  const createMov = useCreateMovimiento();

  // Form state
  const [form, setForm] = useState({ disfraz_id: "", tipo: "entrada" as MovimientoTipo, ubicacion_origen_id: "", ubicacion_destino_id: "", motivo: "" });
  const [disfrazSearch, setDisfrazSearch] = useState("");
  const { data: disfrazResults } = useDisfraces({ page: 0, pageSize: 10, search: disfrazSearch, soloActivos: true });
  const { data: ubicaciones } = useUbicaciones();

  const handleSubmit = async () => {
    if (!form.disfraz_id || !form.tipo) return;
    await createMov.mutateAsync({
      disfraz_id: form.disfraz_id,
      tipo: form.tipo,
      ubicacion_origen_id: form.ubicacion_origen_id || null,
      ubicacion_destino_id: form.ubicacion_destino_id || null,
      motivo: form.motivo || null,
    });
    setOpen(false);
    setForm({ disfraz_id: "", tipo: "entrada", ubicacion_origen_id: "", ubicacion_destino_id: "", motivo: "" });
  };

  const totalPages = Math.ceil((data?.count ?? 0) / 20);

  return (
    <AppLayout>
      <div className="space-y-6">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-3">
            <Truck className="h-6 w-6 text-primary" />
            <h1 className="text-2xl font-bold">Movimientos</h1>
          </div>
          <Dialog open={open} onOpenChange={setOpen}>
            <DialogTrigger asChild>
              <Button><Plus className="h-4 w-4 mr-2" />Registrar Movimiento</Button>
            </DialogTrigger>
            <DialogContent>
              <DialogHeader><DialogTitle>Nuevo Movimiento</DialogTitle></DialogHeader>
              <div className="space-y-4">
                <div>
                  <Label>Buscar Disfraz</Label>
                  <Input placeholder="SKU o nombre..." value={disfrazSearch} onChange={(e) => setDisfrazSearch(e.target.value)} />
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
                  <Label>Tipo</Label>
                  <Select value={form.tipo} onValueChange={(v) => setForm({ ...form, tipo: v as MovimientoTipo })}>
                    <SelectTrigger><SelectValue /></SelectTrigger>
                    <SelectContent>
                      {MOVIMIENTO_TIPOS.map((t) => <SelectItem key={t.value} value={t.value}>{t.label}</SelectItem>)}
                    </SelectContent>
                  </Select>
                </div>
                <div>
                  <Label>Ubicación Origen</Label>
                  <Select value={form.ubicacion_origen_id} onValueChange={(v) => setForm({ ...form, ubicacion_origen_id: v })}>
                    <SelectTrigger><SelectValue placeholder="Opcional" /></SelectTrigger>
                    <SelectContent>
                      {ubicaciones?.map((u) => <SelectItem key={u.id} value={u.id}>{u.path || u.nombre}</SelectItem>)}
                    </SelectContent>
                  </Select>
                </div>
                <div>
                  <Label>Ubicación Destino</Label>
                  <Select value={form.ubicacion_destino_id} onValueChange={(v) => setForm({ ...form, ubicacion_destino_id: v })}>
                    <SelectTrigger><SelectValue placeholder="Opcional" /></SelectTrigger>
                    <SelectContent>
                      {ubicaciones?.map((u) => <SelectItem key={u.id} value={u.id}>{u.path || u.nombre}</SelectItem>)}
                    </SelectContent>
                  </Select>
                </div>
                <div>
                  <Label>Motivo</Label>
                  <Textarea value={form.motivo} onChange={(e) => setForm({ ...form, motivo: e.target.value })} placeholder="Motivo del movimiento..." />
                </div>
                <Button className="w-full" onClick={handleSubmit} disabled={!form.disfraz_id || createMov.isPending}>
                  {createMov.isPending ? "Registrando..." : "Registrar"}
                </Button>
              </div>
            </DialogContent>
          </Dialog>
        </div>

        <div className="flex gap-3">
          <Select value={tipoFilter || "all"} onValueChange={(v) => { setTipoFilter(v === "all" ? "" : v as MovimientoTipo); setPage(0); }}>
            <SelectTrigger className="w-48"><SelectValue placeholder="Filtrar por tipo" /></SelectTrigger>
            <SelectContent>
              <SelectItem value="all">Todos</SelectItem>
              {MOVIMIENTO_TIPOS.map((t) => <SelectItem key={t.value} value={t.value}>{t.label}</SelectItem>)}
            </SelectContent>
          </Select>
        </div>

        <div className="border rounded-lg">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Fecha</TableHead>
                <TableHead>Disfraz</TableHead>
                <TableHead>Tipo</TableHead>
                <TableHead>Origen</TableHead>
                <TableHead>Destino</TableHead>
                <TableHead>Motivo</TableHead>
                <TableHead>Usuario</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {isLoading ? (
                <TableRow><TableCell colSpan={7} className="text-center py-8 text-muted-foreground">Cargando...</TableCell></TableRow>
              ) : data?.data.length === 0 ? (
                <TableRow><TableCell colSpan={7} className="text-center py-8 text-muted-foreground">Sin movimientos registrados</TableCell></TableRow>
              ) : (
                data?.data.map((m) => (
                  <TableRow key={m.id}>
                    <TableCell className="text-sm">{format(new Date(m.created_at), "dd/MM/yy HH:mm", { locale: es })}</TableCell>
                    <TableCell className="font-medium text-sm">{m.disfraces?.sku} — {m.disfraces?.nombre}</TableCell>
                    <TableCell>
                      <Badge variant="outline" className={BADGE_COLORS[m.tipo] || ""}>
                        {MOVIMIENTO_TIPOS.find((t) => t.value === m.tipo)?.label || m.tipo}
                      </Badge>
                    </TableCell>
                    <TableCell className="text-sm text-muted-foreground">{m.ubicacion_origen?.nombre || "—"}</TableCell>
                    <TableCell className="text-sm text-muted-foreground">{m.ubicacion_destino?.nombre || "—"}</TableCell>
                    <TableCell className="text-sm max-w-[200px] truncate">{m.motivo || "—"}</TableCell>
                    <TableCell className="text-sm text-muted-foreground">{m.profiles?.nombre_completo || "—"}</TableCell>
                  </TableRow>
                ))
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
      </div>
    </AppLayout>
  );
}
