import { useState } from "react";
import { Search, Plus, Filter, ChevronLeft, ChevronRight, Package } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Switch } from "@/components/ui/switch";
import { Label } from "@/components/ui/label";
import CondicionBadge from "./CondicionBadge";
import EstadoBadge, { EstadoInfoTooltip } from "./EstadoBadge";
import DisfrazForm from "./DisfrazForm";
import DisfrazDetail from "./DisfrazDetail";
import {
  useDisfraces, useSoftDeleteDisfraz, useReactivateDisfraz,
  CATEGORIAS, CONDICIONES, ESTADOS_GENERALES,
} from "@/hooks/useDisfraces";
import type { Disfraz, DisfrazCategoria, DisfrazCondicion, DisfrazEstadoGeneral } from "@/hooks/useDisfraces";

const PAGE_SIZE = 20;

export default function InventoryList() {
  const [page, setPage] = useState(0);
  const [search, setSearch] = useState("");
  const [categoriaFilter, setCategoriaFilter] = useState<DisfrazCategoria | "">("");
  const [condicionFilter, setCondicionFilter] = useState<DisfrazCondicion | "">("");
  const [estadoFilter, setEstadoFilter] = useState<DisfrazEstadoGeneral | "">("");
  const [soloActivos, setSoloActivos] = useState(true);

  const [formOpen, setFormOpen] = useState(false);
  const [editingDisfraz, setEditingDisfraz] = useState<Disfraz | null>(null);
  const [detailDisfraz, setDetailDisfraz] = useState<Disfraz | null>(null);

  const { data, isLoading } = useDisfraces({
    page, pageSize: PAGE_SIZE,
    search: search || undefined,
    categoria: categoriaFilter,
    condicion: condicionFilter,
    estadoGeneral: estadoFilter,
    soloActivos,
  });

  const softDelete = useSoftDeleteDisfraz();
  const reactivate = useReactivateDisfraz();
  const totalPages = Math.ceil((data?.count ?? 0) / PAGE_SIZE);

  const handleEdit = (d: Disfraz) => { setDetailDisfraz(null); setEditingDisfraz(d); setFormOpen(true); };
  const handleCreate = () => { setEditingDisfraz(null); setFormOpen(true); };

  return (
    <div className="space-y-6 animate-fade-in">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-display font-bold text-foreground">Inventario de Disfraces</h1>
          <div className="flex items-center gap-3 mt-1">
            <p className="text-sm text-muted-foreground">
              {data?.count ?? 0} {soloActivos ? "unidades activas" : "unidades totales"}
            </p>
            <EstadoInfoTooltip />
          </div>
        </div>
        <Button onClick={handleCreate}>
          <Plus className="mr-2 h-4 w-4" /> Nuevo Disfraz
        </Button>
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <div className="relative flex-1 min-w-[240px] max-w-sm">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
          <Input placeholder="Buscar por SKU o nombre..." value={search} onChange={(e) => { setSearch(e.target.value); setPage(0); }} className="pl-9" />
        </div>

        <Select value={categoriaFilter || "__all__"} onValueChange={(v) => { setCategoriaFilter(v === "__all__" ? "" : v as DisfrazCategoria); setPage(0); }}>
          <SelectTrigger className="w-[150px]">
            <Filter className="mr-2 h-3.5 w-3.5 text-muted-foreground" />
            <SelectValue placeholder="Categoría" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="__all__">Todas</SelectItem>
            {CATEGORIAS.map((c) => <SelectItem key={c.value} value={c.value}>{c.label}</SelectItem>)}
          </SelectContent>
        </Select>

        <Select value={estadoFilter || "__all__"} onValueChange={(v) => { setEstadoFilter(v === "__all__" ? "" : v as DisfrazEstadoGeneral); setPage(0); }}>
          <SelectTrigger className="w-[160px]">
            <SelectValue placeholder="Estado" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="__all__">Todos</SelectItem>
            {ESTADOS_GENERALES.map((e) => <SelectItem key={e.value} value={e.value}>{e.label}</SelectItem>)}
          </SelectContent>
        </Select>

        <Select value={condicionFilter || "__all__"} onValueChange={(v) => { setCondicionFilter(v === "__all__" ? "" : v as DisfrazCondicion); setPage(0); }}>
          <SelectTrigger className="w-[150px]">
            <SelectValue placeholder="Condición" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="__all__">Todas</SelectItem>
            {CONDICIONES.map((c) => <SelectItem key={c.value} value={c.value}>{c.label}</SelectItem>)}
          </SelectContent>
        </Select>

        <div className="flex items-center gap-2 ml-auto">
          <Switch id="activos" checked={soloActivos} onCheckedChange={(v) => { setSoloActivos(v); setPage(0); }} />
          <Label htmlFor="activos" className="text-sm text-muted-foreground cursor-pointer">Solo activos</Label>
        </div>
      </div>

      <div className="rounded-lg border bg-card overflow-hidden">
        <Table>
          <TableHeader>
            <TableRow className="bg-muted/50">
              <TableHead className="w-[110px]">SKU</TableHead>
              <TableHead>Nombre</TableHead>
              <TableHead className="w-[100px]">Categoría</TableHead>
              <TableHead className="w-[80px]">Talla</TableHead>
              <TableHead className="w-[110px]">Condición</TableHead>
              <TableHead className="w-[130px]">Estado</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {isLoading ? (
              Array.from({ length: 5 }).map((_, i) => (
                <TableRow key={i}>
                  {Array.from({ length: 6 }).map((_, j) => (
                    <TableCell key={j}><div className="h-4 w-20 animate-pulse rounded bg-muted" /></TableCell>
                  ))}
                </TableRow>
              ))
            ) : data?.data.length === 0 ? (
              <TableRow>
                <TableCell colSpan={6} className="h-32 text-center">
                  <div className="flex flex-col items-center gap-2 text-muted-foreground">
                    <Package className="h-8 w-8" />
                    <p>No se encontraron disfraces</p>
                  </div>
                </TableCell>
              </TableRow>
            ) : (
              data?.data.map((d) => (
                <TableRow key={d.id} className="cursor-pointer hover:bg-muted/30 transition-colors" onClick={() => setDetailDisfraz(d)}>
                  <TableCell className="font-mono text-xs">{d.sku}</TableCell>
                  <TableCell className="font-medium">{d.nombre}</TableCell>
                  <TableCell className="text-sm capitalize">{d.categoria}</TableCell>
                  <TableCell className="text-sm">{d.talla ?? "—"}</TableCell>
                  <TableCell><CondicionBadge condicion={d.condicion_general} /></TableCell>
                  <TableCell><EstadoBadge estado={d.estado_general} /></TableCell>
                </TableRow>
              ))
            )}
          </TableBody>
        </Table>
      </div>

      {totalPages > 1 && (
        <div className="flex items-center justify-between">
          <p className="text-sm text-muted-foreground">Página {page + 1} de {totalPages}</p>
          <div className="flex gap-2">
            <Button variant="outline" size="sm" disabled={page === 0} onClick={() => setPage((p) => p - 1)}>
              <ChevronLeft className="h-4 w-4" />
            </Button>
            <Button variant="outline" size="sm" disabled={page >= totalPages - 1} onClick={() => setPage((p) => p + 1)}>
              <ChevronRight className="h-4 w-4" />
            </Button>
          </div>
        </div>
      )}

      <DisfrazForm open={formOpen} onClose={() => { setFormOpen(false); setEditingDisfraz(null); }} disfraz={editingDisfraz} />
      <DisfrazDetail
        open={!!detailDisfraz} onClose={() => setDetailDisfraz(null)} disfraz={detailDisfraz}
        onEdit={handleEdit}
        onDelete={(id, reason) => softDelete.mutate({ id, reason })}
        onReactivate={(id) => reactivate.mutate(id)}
      />
    </div>
  );
}
