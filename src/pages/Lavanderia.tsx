import { useState } from "react";
import AppLayout from "@/components/layout/AppLayout";
import { useLavanderia, useCreateOrdenLavanderia, useCompletarLavanderia, LAVANDERIA_ESTADOS, type OrdenLavanderiaEstado, type OrdenLavanderiaPrioridad } from "@/hooks/useLavanderia";
import { useDisfraces } from "@/hooks/useDisfraces";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { Plus, Sparkles, CheckCircle2 } from "lucide-react";
import { format, differenceInDays } from "date-fns";
import { es } from "date-fns/locale";

const ESTADO_COLORS: Record<string, string> = {
  pendiente: "bg-warning/10 text-warning border-warning/20",
  en_proceso: "bg-info/10 text-info border-info/20",
  completado: "bg-success/10 text-success border-success/20",
};

export default function Lavanderia() {
  const [page, setPage] = useState(0);
  const [estadoFilter, setEstadoFilter] = useState<OrdenLavanderiaEstado | "">("");
  const [openNew, setOpenNew] = useState(false);

  const { data, isLoading } = useLavanderia({ page, pageSize: 20, estado: estadoFilter });
  const createOrden = useCreateOrdenLavanderia();
  const completar = useCompletarLavanderia();

  const [form, setForm] = useState({ disfraz_id: "", fecha_ingreso: new Date().toISOString().slice(0, 16), prioridad: "normal" as OrdenLavanderiaPrioridad, tipo_lavado: "", comentarios: "" });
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
    setForm({ disfraz_id: "", fecha_ingreso: new Date().toISOString().slice(0, 16), prioridad: "normal", tipo_lavado: "", comentarios: "" });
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
          <Dialog open={openNew} onOpenChange={setOpenNew}>
            <DialogTrigger asChild>
              <Button><Plus className="h-4 w-4 mr-2" />Enviar a Lavandería</Button>
            </DialogTrigger>
            <DialogContent>
              <DialogHeader><DialogTitle>Enviar a Lavandería</DialogTitle></DialogHeader>
              <div className="space-y-4">
                <div>
                  <Label>Disfraz</Label>
                  <Input placeholder="Buscar por SKU o nombre..." value={disfrazSearch} onChange={(e) => setDisfrazSearch(e.target.value)} />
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
                  <Select value={form.prioridad} onValueChange={(v) => setForm({ ...form, prioridad: v as OrdenLavanderiaPrioridad })}>
                    <SelectTrigger><SelectValue /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="normal">Normal</SelectItem>
                      <SelectItem value="urgente">Urgente ⚡</SelectItem>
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
        </div>

        <div className="flex gap-3">
          <Select value={estadoFilter || "all"} onValueChange={(v) => { setEstadoFilter(v === "all" ? "" : v as OrdenLavanderiaEstado); setPage(0); }}>
            <SelectTrigger className="w-48"><SelectValue placeholder="Filtrar por estado" /></SelectTrigger>
            <SelectContent>
              <SelectItem value="all">Todos</SelectItem>
              {LAVANDERIA_ESTADOS.map((e) => <SelectItem key={e.value} value={e.value}>{e.label}</SelectItem>)}
            </SelectContent>
          </Select>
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
                <TableHead>Acciones</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {isLoading ? (
                <TableRow><TableCell colSpan={7} className="text-center py-8 text-muted-foreground">Cargando...</TableCell></TableRow>
              ) : data?.data.length === 0 ? (
                <TableRow><TableCell colSpan={7} className="text-center py-8 text-muted-foreground">Sin órdenes de lavandería</TableCell></TableRow>
              ) : (
                data?.data.map((o) => {
                  const dias = o.fecha_salida_real
                    ? differenceInDays(new Date(o.fecha_salida_real), new Date(o.fecha_ingreso))
                    : differenceInDays(new Date(), new Date(o.fecha_ingreso));
                  return (
                    <TableRow key={o.id}>
                      <TableCell className="text-sm">{format(new Date(o.fecha_ingreso), "dd/MM/yy HH:mm", { locale: es })}</TableCell>
                      <TableCell className="font-medium text-sm">{o.disfraces?.sku} — {o.disfraces?.nombre}</TableCell>
                      <TableCell>
                        <Badge variant="outline" className={ESTADO_COLORS[o.estado] || ""}>{LAVANDERIA_ESTADOS.find((e) => e.value === o.estado)?.label}</Badge>
                      </TableCell>
                      <TableCell>
                        {o.prioridad === "urgente" ? <Badge variant="destructive">Urgente ⚡</Badge> : <span className="text-sm text-muted-foreground">Normal</span>}
                      </TableCell>
                      <TableCell className="text-sm font-medium">{dias}d</TableCell>
                      <TableCell className="text-sm max-w-[200px] truncate">{o.comentarios || "—"}</TableCell>
                      <TableCell>
                        {o.estado !== "completado" && (
                          <Button variant="outline" size="sm" onClick={() => completar.mutate({ id: o.id, disfrazId: o.disfraz_id })} disabled={completar.isPending}>
                            <CheckCircle2 className="h-3.5 w-3.5 mr-1" />Completar
                          </Button>
                        )}
                      </TableCell>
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
      </div>
    </AppLayout>
  );
}
