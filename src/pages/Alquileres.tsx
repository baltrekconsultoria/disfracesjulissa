import { useState } from "react";
import AppLayout from "@/components/layout/AppLayout";
import { useAlquileres, useCreateAlquiler, useDevolucionAlquiler, ALQUILER_ESTADOS, type AlquilerEstado } from "@/hooks/useAlquileres";
import { useClientes, useCreateCliente } from "@/hooks/useClientes";
import { useDisfraces } from "@/hooks/useDisfraces";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { Plus, RotateCcw, Undo2 } from "lucide-react";
import { format } from "date-fns";
import { es } from "date-fns/locale";

const ESTADO_COLORS: Record<string, string> = {
  reservado: "bg-info/10 text-info border-info/20",
  activo: "bg-warning/10 text-warning border-warning/20",
  devuelto: "bg-success/10 text-success border-success/20",
  vencido: "bg-destructive/10 text-destructive border-destructive/20",
};

export default function Alquileres() {
  const [page, setPage] = useState(0);
  const [estadoFilter, setEstadoFilter] = useState<AlquilerEstado | "">("");
  const [openNew, setOpenNew] = useState(false);
  const [openCliente, setOpenCliente] = useState(false);

  const { data, isLoading } = useAlquileres({ page, pageSize: 20, estado: estadoFilter });
  const createAlquiler = useCreateAlquiler();
  const devolucion = useDevolucionAlquiler();

  // Form
  const [form, setForm] = useState({ disfraz_id: "", cliente_id: "", fecha_devolucion_esperada: "", monto: "", garantia: "", notas: "" });
  const [disfrazSearch, setDisfrazSearch] = useState("");
  const { data: disfrazResults } = useDisfraces({ page: 0, pageSize: 10, search: disfrazSearch, soloActivos: true, estadoGeneral: "disponible" });

  // Clientes
  const [clienteSearch, setClienteSearch] = useState("");
  const { data: clientes } = useClientes(clienteSearch);
  const [nuevoCliente, setNuevoCliente] = useState({ nombre: "", dni: "", telefono: "" });
  const createCliente = useCreateCliente();

  const handleSubmit = async () => {
    if (!form.disfraz_id || !form.cliente_id) return;
    await createAlquiler.mutateAsync({
      disfraz_id: form.disfraz_id,
      cliente_id: form.cliente_id,
      fecha_devolucion_esperada: form.fecha_devolucion_esperada || null,
      monto: form.monto ? parseFloat(form.monto) : null,
      garantia: form.garantia ? parseFloat(form.garantia) : null,
      notas: form.notas || null,
    });
    setOpenNew(false);
    setForm({ disfraz_id: "", cliente_id: "", fecha_devolucion_esperada: "", monto: "", garantia: "", notas: "" });
    setDisfrazSearch("");
    setClienteSearch("");
  };

  const handleCrearCliente = async () => {
    if (!nuevoCliente.nombre) return;
    const result = await createCliente.mutateAsync(nuevoCliente);
    setForm({ ...form, cliente_id: (result as any).id });
    setClienteSearch(nuevoCliente.nombre);
    setOpenCliente(false);
    setNuevoCliente({ nombre: "", dni: "", telefono: "" });
  };

  const totalPages = Math.ceil((data?.count ?? 0) / 20);

  return (
    <AppLayout>
      <div className="space-y-6">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-3">
            <RotateCcw className="h-6 w-6 text-primary" />
            <h1 className="text-2xl font-bold">Alquileres</h1>
          </div>
          <Dialog open={openNew} onOpenChange={setOpenNew}>
            <DialogTrigger asChild>
              <Button><Plus className="h-4 w-4 mr-2" />Nuevo Alquiler</Button>
            </DialogTrigger>
            <DialogContent className="max-w-lg">
              <DialogHeader><DialogTitle>Registrar Alquiler</DialogTitle></DialogHeader>
              <div className="space-y-4">
                <div>
                  <Label>Disfraz (solo disponibles)</Label>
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
                  <Label>Cliente</Label>
                  <div className="flex gap-2">
                    <div className="flex-1">
                      <Input placeholder="Buscar cliente..." value={clienteSearch} onChange={(e) => setClienteSearch(e.target.value)} />
                      {clientes && clientes.length > 0 && clienteSearch && (
                        <div className="border rounded-md mt-1 max-h-32 overflow-y-auto">
                          {clientes.map((c) => (
                            <button key={c.id} className="w-full text-left px-3 py-2 hover:bg-muted text-sm" onClick={() => { setForm({ ...form, cliente_id: c.id }); setClienteSearch(c.nombre); }}>
                              {c.nombre} {c.dni ? `(${c.dni})` : ""}
                            </button>
                          ))}
                        </div>
                      )}
                    </div>
                    <Dialog open={openCliente} onOpenChange={setOpenCliente}>
                      <DialogTrigger asChild>
                        <Button variant="outline" size="icon"><Plus className="h-4 w-4" /></Button>
                      </DialogTrigger>
                      <DialogContent>
                        <DialogHeader><DialogTitle>Nuevo Cliente</DialogTitle></DialogHeader>
                        <div className="space-y-3">
                          <div><Label>Nombre</Label><Input value={nuevoCliente.nombre} onChange={(e) => setNuevoCliente({ ...nuevoCliente, nombre: e.target.value })} /></div>
                          <div><Label>DNI</Label><Input value={nuevoCliente.dni} onChange={(e) => setNuevoCliente({ ...nuevoCliente, dni: e.target.value })} /></div>
                          <div><Label>Teléfono</Label><Input value={nuevoCliente.telefono} onChange={(e) => setNuevoCliente({ ...nuevoCliente, telefono: e.target.value })} /></div>
                          <Button className="w-full" onClick={handleCrearCliente} disabled={!nuevoCliente.nombre}>Crear Cliente</Button>
                        </div>
                      </DialogContent>
                    </Dialog>
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div><Label>Monto (S/)</Label><Input type="number" value={form.monto} onChange={(e) => setForm({ ...form, monto: e.target.value })} /></div>
                  <div><Label>Garantía (S/)</Label><Input type="number" value={form.garantia} onChange={(e) => setForm({ ...form, garantia: e.target.value })} /></div>
                </div>
                <div><Label>Fecha devolución esperada</Label><Input type="date" value={form.fecha_devolucion_esperada} onChange={(e) => setForm({ ...form, fecha_devolucion_esperada: e.target.value })} /></div>
                <div><Label>Notas</Label><Textarea value={form.notas} onChange={(e) => setForm({ ...form, notas: e.target.value })} /></div>
                <Button className="w-full" onClick={handleSubmit} disabled={!form.disfraz_id || !form.cliente_id || createAlquiler.isPending}>
                  {createAlquiler.isPending ? "Registrando..." : "Registrar Alquiler"}
                </Button>
              </div>
            </DialogContent>
          </Dialog>
        </div>

        <div className="flex gap-3">
          <Select value={estadoFilter || "all"} onValueChange={(v) => { setEstadoFilter(v === "all" ? "" : v as AlquilerEstado); setPage(0); }}>
            <SelectTrigger className="w-48"><SelectValue placeholder="Filtrar por estado" /></SelectTrigger>
            <SelectContent>
              <SelectItem value="all">Todos</SelectItem>
              {ALQUILER_ESTADOS.map((e) => <SelectItem key={e.value} value={e.value}>{e.label}</SelectItem>)}
            </SelectContent>
          </Select>
        </div>

        <div className="border rounded-lg">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Fecha Salida</TableHead>
                <TableHead>Disfraz</TableHead>
                <TableHead>Cliente</TableHead>
                <TableHead>Estado</TableHead>
                <TableHead>Monto</TableHead>
                <TableHead>Devolución Esp.</TableHead>
                <TableHead>Acciones</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {isLoading ? (
                <TableRow><TableCell colSpan={7} className="text-center py-8 text-muted-foreground">Cargando...</TableCell></TableRow>
              ) : data?.data.length === 0 ? (
                <TableRow><TableCell colSpan={7} className="text-center py-8 text-muted-foreground">Sin alquileres registrados</TableCell></TableRow>
              ) : (
                data?.data.map((a) => (
                  <TableRow key={a.id}>
                    <TableCell className="text-sm">{format(new Date(a.fecha_salida), "dd/MM/yy", { locale: es })}</TableCell>
                    <TableCell className="font-medium text-sm">{a.disfraces?.sku} — {a.disfraces?.nombre}</TableCell>
                    <TableCell className="text-sm">{a.clientes?.nombre}</TableCell>
                    <TableCell>
                      <Badge variant="outline" className={ESTADO_COLORS[a.estado] || ""}>{ALQUILER_ESTADOS.find((e) => e.value === a.estado)?.label}</Badge>
                    </TableCell>
                    <TableCell className="text-sm">{a.monto ? `S/ ${a.monto}` : "—"}</TableCell>
                    <TableCell className="text-sm">{a.fecha_devolucion_esperada ? format(new Date(a.fecha_devolucion_esperada), "dd/MM/yy") : "—"}</TableCell>
                    <TableCell>
                      {a.estado === "activo" && (
                        <Button variant="outline" size="sm" onClick={() => devolucion.mutate({ id: a.id, disfrazId: a.disfraz_id })} disabled={devolucion.isPending}>
                          <Undo2 className="h-3.5 w-3.5 mr-1" />Devolver
                        </Button>
                      )}
                    </TableCell>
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
