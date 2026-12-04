import { useState, useCallback, useEffect, useRef } from "react";
import {
  Search, Plus, Filter, ChevronLeft, ChevronRight, Package,
  ArrowUpDown, ArrowUp, ArrowDown, Pencil, Eye, Trash2,
  AlertTriangle, ImageIcon, Cloud, Check, ChevronsUpDown, X,
} from "lucide-react";
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from "@/components/ui/command";
import SyncDriveDialog from "./SyncDriveDialog";
import { useQueryClient } from "@tanstack/react-query";
import { usePermissions } from "@/hooks/usePermissions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Switch } from "@/components/ui/switch";
import { Label } from "@/components/ui/label";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { Skeleton } from "@/components/ui/skeleton";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import EstadoBadge, { EstadoAlquilerBadge } from "./EstadoBadge";
import DisfrazForm from "./DisfrazForm";
import DisfrazPedidoRapidoDialog from "./DisfrazPedidoRapidoDialog";
import AjustePreciosDialog from "./AjustePreciosDialog";
import ImportarExcelDialog from "./ImportarExcelDialog";
import CompletarDisfracesDialog from "./CompletarDisfracesDialog";
import { FileUp, ListChecks } from "lucide-react";
import { useAuth } from "@/hooks/useAuth";
import { Percent } from "lucide-react";
import DisfrazDetail from "./DisfrazDetail";
import { useDebounce } from "@/hooks/useDebounce";
import { ubicacionesHoja, useUbicaciones } from "@/hooks/useUbicaciones";
import {
  useDisfraces, useSoftDeleteDisfraz, useReactivateDisfraz, useUpdateDisfraz,
  CATEGORIAS, ESTADOS_ALQUILER, SUBCATEGORIAS_VESTUARIO,
} from "@/hooks/useDisfraces";
import { useTaxonomiaValues } from "@/hooks/useTaxonomias";
import { MultiSelect } from "@/components/ui/multi-select";
import type {
  Disfraz, DisfrazCategoria, DisfrazEstadoAlquiler,
  SortColumn, SortDirection,
} from "@/hooks/useDisfraces";
import { cn } from "@/lib/utils";
import { thumbUrl } from "@/lib/imageUrl";
import { extractDisfrazIdFromScan } from "@/hooks/useScannerInput";
import { supabase } from "@/integrations/supabase/client";
import { toast } from "sonner";
import CameraScanButton from "@/components/scanner/CameraScanButton";
import { BotonDescargar } from "@/components/common/BotonDescargar";
import { traerTodo } from "@/lib/exportar";
import { fetchDisfraces, CATEGORIAS as CATS_EXP, ESTADOS_ALQUILER as EST_EXP } from "@/hooks/useDisfraces";

const PAGE_SIZE = 25;

// Sortable column header component
function SortableHeader({
  label, column, currentSort, currentDir, onSort,
}: {
  label: string;
  column: SortColumn;
  currentSort: SortColumn;
  currentDir: SortDirection;
  onSort: (col: SortColumn) => void;
}) {
  const isActive = currentSort === column;
  const Icon = isActive ? (currentDir === "asc" ? ArrowUp : ArrowDown) : ArrowUpDown;

  return (
    <button
      className="flex items-center gap-1 hover:text-foreground transition-colors text-left w-full"
      onClick={() => onSort(column)}
    >
      {label}
      <Icon className={cn("h-3 w-3", isActive ? "text-foreground" : "text-muted-foreground/40")} />
    </button>
  );
}

// Inline status selector with popover (or read-only badge)
function InlineStatusSelect({
  disfrazId, currentStatus, onChangeStatus, readOnly,
}: {
  disfrazId: string;
  currentStatus: DisfrazEstadoAlquiler;
  onChangeStatus: (id: string, estado: DisfrazEstadoAlquiler) => void;
  readOnly?: boolean;
}) {
  const [open, setOpen] = useState(false);

  if (readOnly) {
    return <EstadoAlquilerBadge estado={currentStatus} />;
  }

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <button type="button" className="cursor-pointer hover:ring-2 hover:ring-primary/30 rounded-full transition-all">
          <EstadoAlquilerBadge estado={currentStatus} />
        </button>
      </PopoverTrigger>
      <PopoverContent className="w-40 p-1" align="start">
        {ESTADOS_ALQUILER.map((e) => (
          <button
            key={e.value}
            onClick={() => { onChangeStatus(disfrazId, e.value); setOpen(false); }}
            className={cn(
              "w-full text-left px-3 py-1.5 text-sm rounded-md hover:bg-muted transition-colors",
              e.value === currentStatus && "bg-muted font-medium"
            )}
          >
            {e.label}
          </button>
        ))}
      </PopoverContent>
    </Popover>
  );
}

export default function InventoryList() {
  const { hasPermission } = usePermissions();
  const { isAdmin } = useAuth();
  const [preciosOpen, setPreciosOpen] = useState(false);
  const canWrite = hasPermission("inventario", "write");
  const queryClient = useQueryClient();
  // Filters
  const [page, setPage] = useState(0);
  const [categoriaFilter, setCategoriaFilter] = useState<DisfrazCategoria | "">("");
  
  const [estadoAlquilerFilter, setEstadoAlquilerFilter] = useState<DisfrazEstadoAlquiler | "">("");
  const [tallaInput, setTallaInput] = useState("");
  const talla = useDebounce(tallaInput, 350);
  const [ubicacionFilter, setUbicacionFilter] = useState("");
  const [subcategoriasFilter, setSubcategoriasFilter] = useState<string[]>([]);
  const [ubicacionPopoverOpen, setUbicacionPopoverOpen] = useState(false);
  const [soloActivos, setSoloActivos] = useState(true);
  const subVestDb = useTaxonomiaValues("subcategoria_vestuario");
  const subVestOptions = subVestDb.length > 0 ? subVestDb : SUBCATEGORIAS_VESTUARIO;

  // Sorting
  const [sortBy, setSortBy] = useState<SortColumn>("created_at");
  const [sortDir, setSortDir] = useState<SortDirection>("desc");

  // Modals
  const [formOpen, setFormOpen] = useState(false);
  const [importOpen, setImportOpen] = useState(false);
  const [completarOpen, setCompletarOpen] = useState(false);
  const [pedidoOpen, setPedidoOpen] = useState(false);
  const [editingDisfraz, setEditingDisfraz] = useState<Disfraz | null>(null);
  const [detailDisfraz, setDetailDisfraz] = useState<Disfraz | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [syncDriveOpen, setSyncDriveOpen] = useState(false);
  const [previewImage, setPreviewImage] = useState<{ url: string; sku: string; nombre: string } | null>(null);

  // === SCANNER ARCHITECTURE ===
  // The scanner input uses an UNCONTROLLED input + ref buffer.
  // This prevents React re-renders during the HID scanner burst (CHZ 6007 sends
  // ~30 chars in <50ms). The search state is only updated via debounced manual typing.
  // Scan resolution happens ONLY on Enter/Tab from the DOM value directly.
  const searchInputRef = useRef<HTMLInputElement>(null);
  const [searchText, setSearchText] = useState(""); // only for manual text search
  const searchDebounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  /** Re-focus (and select) the search input WITHOUT clearing the active filter. */
  const refocusSearch = useCallback(() => {
    setTimeout(() => {
      searchInputRef.current?.focus();
      searchInputRef.current?.select();
    }, 80);
  }, []);

  /** Explicit clear — only from the X button or "Limpiar filtros". */
  const clearSearch = useCallback(() => {
    if (searchInputRef.current) searchInputRef.current.value = "";
    setSearchText("");
    setPage(0);
    setTimeout(() => searchInputRef.current?.focus(), 80);
  }, []);

  // Re-focus scanner input when detail modal closes (filter is preserved)
  const handleDetailClose = useCallback(() => {
    setDetailDisfraz(null);
    setDetailLoading(false);
    refocusSearch();
  }, [refocusSearch]);


  // Auto-focus on mount
  useEffect(() => {
    const t = setTimeout(() => searchInputRef.current?.focus(), 100);
    return () => clearTimeout(t);
  }, []);

  /**
   * onChange — only schedules debounced search text update for manual typing.
   * Does NOT trigger scan detection. Does NOT cause heavy re-renders during HID burst.
   */
  const handleSearchChange = useCallback(() => {
    if (searchDebounceRef.current) clearTimeout(searchDebounceRef.current);
    searchDebounceRef.current = setTimeout(() => {
      const val = searchInputRef.current?.value?.trim() ?? "";
      setSearchText(val);
      setPage(0);
    }, 400);
  }, []);

  // Cleanup debounce on unmount
  useEffect(() => {
    return () => {
      if (searchDebounceRef.current) clearTimeout(searchDebounceRef.current);
    };
  }, []);

  /**
   * Core scan handler — triggers ONLY on Enter/Tab/NumpadEnter.
   * Reads the raw DOM value (bypasses React state entirely).
   * Resolution order: UUID/URL → exact SKU → error feedback.
   */
  const processScanRaw = useCallback(async (raw: string) => {
    const value = raw.trim();
    if (!value) return;

    if (searchDebounceRef.current) clearTimeout(searchDebounceRef.current);

    console.debug("[QR-Inventario] Valor crudo:", JSON.stringify(value));

    const scannedId = extractDisfrazIdFromScan(value);

    if (scannedId) {
      console.debug("[QR-Inventario] UUID extraído:", scannedId);
      setDetailLoading(true);
      setDetailDisfraz(null);
      try {
        const d = await queryClient.fetchQuery({
          queryKey: ["disfraz-scan", scannedId],
          queryFn: async () => {
            const { data, error } = await supabase
              .from("disfraces")
              .select("*, ubicaciones(path, nombre)")
              .eq("id", scannedId)
              .maybeSingle();
            if (error) throw error;
            return data;
          },
          staleTime: 5 * 60 * 1000,
        });
        if (!d) {
          toast.error("Disfraz no encontrado", { description: `UUID: ${scannedId.substring(0, 8)}…` });
        } else {
          setDetailDisfraz(d as unknown as Disfraz);
        }
      } catch (err) {
        console.error("[QR-Inventario] Error en consulta:", err);
        toast.error("Error al buscar el disfraz escaneado");
      } finally {
        setDetailLoading(false);
        refocusSearch();
      }
      return;
    }

    setDetailLoading(true);
    setDetailDisfraz(null);
    try {
      const { data: results } = await supabase
        .from("disfraces")
        .select("*, ubicaciones(path, nombre)")
        .eq("sku", value.toUpperCase())
        .limit(1);
      if (results && results.length > 0) {
        setDetailDisfraz(results[0] as unknown as Disfraz);
        toast.success(`Encontrado: ${results[0].sku}`);
      } else {
        const { data: partial } = await supabase
          .from("disfraces")
          .select("*, ubicaciones(path, nombre)")
          .ilike("sku", `%${value}%`)
          .limit(1);
        if (partial && partial.length > 0) {
          setDetailDisfraz(partial[0] as unknown as Disfraz);
          toast.success(`Encontrado: ${partial[0].sku}`);
        } else {
          toast.error("Código no reconocido", { description: `"${value}" no corresponde a ningún disfraz` });
        }
      }
    } catch (err) {
      console.error("[QR-Inventario] Error en búsqueda SKU:", err);
      toast.error("Error al buscar por SKU");
    } finally {
      setDetailLoading(false);
      refocusSearch();
    }
  }, [queryClient, refocusSearch]);

  /**
   * Enter/Tab: si es QR/UUID o SKU exacto → escaneo (abre ficha).
   * Si es texto libre → aplica el filtro de inmediato y lo mantiene.
   */
  const handleScanKeyDown = useCallback(async (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key !== "Enter" && e.key !== "Tab") return;
    const raw = (e.target as HTMLInputElement).value.trim();
    if (!raw) return;
    e.preventDefault();
    const isScan = !!extractDisfrazIdFromScan(raw) || /^DJ-?\d+$/i.test(raw);
    if (isScan) {
      await processScanRaw(raw);
      return;
    }
    if (searchDebounceRef.current) clearTimeout(searchDebounceRef.current);
    setSearchText(raw);
    setPage(0);
  }, [processScanRaw]);


  const search = useDebounce(searchText, 350);

  // searchText is updated by debounced onChange, no need for extra effect

  // Data
  const { data: ubicaciones } = useUbicaciones();
  const cuartos = ubicacionesHoja(ubicaciones ?? []);

  const { data, isLoading, isError, error, isFetching } = useDisfraces({
    page, pageSize: PAGE_SIZE,
    search: search || undefined,
    categoria: categoriaFilter,
    estadoAlquiler: estadoAlquilerFilter,
    talla: talla || undefined,
    ubicacionId: ubicacionFilter || undefined,
    subcategoriasIn: subcategoriasFilter.length > 0 ? subcategoriasFilter : undefined,
    soloActivos,
    sortBy,
    sortDir,
  });

  const softDelete = useSoftDeleteDisfraz();
  const reactivate = useReactivateDisfraz();
  const updateDisfraz = useUpdateDisfraz();
  const totalPages = Math.ceil((data?.count ?? 0) / PAGE_SIZE);

  const handleInlineStatusChange = useCallback((id: string, estado: DisfrazEstadoAlquiler) => {
    updateDisfraz.mutate({ id, estado_alquiler: estado } as any);
  }, [updateDisfraz]);

  const handleSort = useCallback((col: SortColumn) => {
    if (sortBy === col) {
      setSortDir((d) => (d === "asc" ? "desc" : "asc"));
    } else {
      setSortBy(col);
      setSortDir("asc");
    }
    setPage(0);
  }, [sortBy]);

  const handleEdit = (d: Disfraz) => { setDetailDisfraz(null); setEditingDisfraz(d); setFormOpen(true); };
  const handleCreate = () => { setEditingDisfraz(null); setFormOpen(true); };

  const resetFilters = () => {
    clearSearch(); setCategoriaFilter(""); setEstadoAlquilerFilter("");
    setTallaInput(""); setUbicacionFilter(""); setSubcategoriasFilter([]); setPage(0);
  };

  const hasFilters = !!(searchText || categoriaFilter || estadoAlquilerFilter || tallaInput || ubicacionFilter || subcategoriasFilter.length > 0);

  return (
    <div className="space-y-5 animate-fade-in">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-display font-bold text-foreground">Inventario de Disfraces</h1>
          <div className="flex items-center gap-3 mt-1">
            <p className="text-sm text-muted-foreground">
              {data?.count != null ? data.count.toLocaleString("es-PE") : "—"} {estadoAlquilerFilter === "de_baja" ? "de baja" : soloActivos ? "activos" : "totales"}
            </p>
            {isFetching && !isLoading && (
              <span className="text-xs text-muted-foreground animate-pulse">Actualizando...</span>
            )}
          </div>
        </div>
        {canWrite && (
          <div className="flex items-center gap-2">
            {isAdmin && (
              <Button variant="outline" onClick={() => setPreciosOpen(true)}>
                <Percent className="mr-2 h-4 w-4" /> Ajustar precios
              </Button>
            )}
            <Button variant="outline" onClick={() => setSyncDriveOpen(true)}>
              <Cloud className="mr-2 h-4 w-4" /> Sincronizar Drive
            </Button>
            <Button variant="outline" onClick={() => setPedidoOpen(true)}>
              <Plus className="mr-2 h-4 w-4" /> Disfraz a pedido (rápido)
            </Button>
            <Button variant="outline" onClick={() => setImportOpen(true)}>
              <FileUp className="mr-2 h-4 w-4" /> Importar Excel
            </Button>
            <Button variant="outline" onClick={() => setCompletarOpen(true)}>
              <ListChecks className="mr-2 h-4 w-4" /> Completar nuevos
            </Button>
            <Button onClick={handleCreate}>
              <Plus className="mr-2 h-4 w-4" /> Nuevo Disfraz
            </Button>
          </div>
        )}
      </div>

      {/* Filters row 1: search + quick filters */}
      <div className="flex flex-wrap items-center gap-3">
        <div className="relative flex-1 min-w-[260px] max-w-md">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
          <Input
            placeholder="Buscar SKU, nombre o escanear QR..."
            className="pl-9 pr-9"
            onChange={handleSearchChange}
            onKeyDown={handleScanKeyDown}
            ref={searchInputRef}
            autoFocus
          />
          {searchText && (
            <button
              type="button"
              aria-label="Limpiar búsqueda"
              onClick={clearSearch}
              className="absolute right-2 top-1/2 -translate-y-1/2 p-1 rounded-sm text-muted-foreground hover:text-foreground"
            >
              <X className="h-4 w-4" />
            </button>
          )}

        </div>
        <CameraScanButton onScan={(raw) => processScanRaw(raw)} />

        <div className="flex flex-col gap-1">
          <Label className="text-xs text-muted-foreground px-0.5">Categoría</Label>
          <Select value={categoriaFilter || "__all__"} onValueChange={(v) => { setCategoriaFilter(v === "__all__" ? "" : v as DisfrazCategoria); setPage(0); }}>
            <SelectTrigger className="w-[150px]">
              <Filter className="mr-2 h-3.5 w-3.5 text-muted-foreground" />
              <SelectValue placeholder="Disfraz" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="__all__">Todas</SelectItem>
              {CATEGORIAS.map((c) => <SelectItem key={c.value} value={c.value}>{c.label}</SelectItem>)}
            </SelectContent>
          </Select>
        </div>

        <div className="flex flex-col gap-1">
          <Label className="text-xs text-muted-foreground px-0.5">Estado</Label>
          <Select value={estadoAlquilerFilter || "__all__"} onValueChange={(v) => {
            setEstadoAlquilerFilter(v === "__all__" ? "" : v as DisfrazEstadoAlquiler);
            if (v === "de_baja") setSoloActivos(false);
            setPage(0);
          }}>
            <SelectTrigger className="w-[160px]">
              <SelectValue placeholder="Estado" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="__all__">Todos</SelectItem>
              {ESTADOS_ALQUILER.map((e) => <SelectItem key={e.value} value={e.value}>{e.label}</SelectItem>)}
            </SelectContent>
          </Select>
        </div>

        <div className="flex flex-col gap-1">
          <Label className="text-xs text-muted-foreground px-0.5">Talla</Label>
          <Input
            placeholder="Ej. M, 10..."
            value={tallaInput}
            onChange={(e) => { setTallaInput(e.target.value); setPage(0); }}
            className="w-[110px]"
          />
        </div>

        <div className="flex flex-col gap-1">
          <Label className="text-xs text-muted-foreground px-0.5">Ubicación</Label>
          <Popover open={ubicacionPopoverOpen} onOpenChange={setUbicacionPopoverOpen}>
            <PopoverTrigger asChild>
              <Button variant="outline" role="combobox" className="w-[240px] justify-between font-normal">
                <span className="truncate text-left">
                  {ubicacionFilter
                    ? (cuartos.find((u) => u.id === ubicacionFilter)?.path ?? "Ubicación")
                    : "Todas las ubicaciones"}
                </span>
                <ChevronsUpDown className="ml-2 h-4 w-4 shrink-0 opacity-50" />
              </Button>
            </PopoverTrigger>
            <PopoverContent className="w-[360px] p-0" align="start">
              <Command>
                <CommandInput placeholder="Buscar ubicación (almacén, sector...)" />
                <CommandList>
                  <CommandEmpty>Sin coincidencias.</CommandEmpty>
                  <CommandGroup>
                    <CommandItem
                      value="__todas__ todas las ubicaciones"
                      onSelect={() => { setUbicacionFilter(""); setPage(0); setUbicacionPopoverOpen(false); }}
                    >
                      <Check className={cn("mr-2 h-4 w-4", !ubicacionFilter ? "opacity-100" : "opacity-0")} />
                      Todas las ubicaciones
                    </CommandItem>
                    {cuartos.map((u) => (
                      <CommandItem
                        key={u.id}
                        value={`${u.path} ${u.nombre}`}
                        onSelect={() => { setUbicacionFilter(u.id); setPage(0); setUbicacionPopoverOpen(false); }}
                      >
                        <Check className={cn("mr-2 h-4 w-4 shrink-0", ubicacionFilter === u.id ? "opacity-100" : "opacity-0")} />
                        <span className="truncate text-xs">{u.path}</span>
                      </CommandItem>
                    ))}
                  </CommandGroup>
                </CommandList>
              </Command>
            </PopoverContent>
          </Popover>
        </div>

        <div className="flex flex-col gap-1">
          <Label className="text-xs text-muted-foreground px-0.5">Subcategorías</Label>
          <div className="w-[240px]">
            <MultiSelect
              options={subVestOptions}
              value={subcategoriasFilter}
              onChange={(v) => { setSubcategoriasFilter(v); setPage(0); }}
              placeholder="Subcategorías..."
            />
          </div>
        </div>


        <div className="flex items-center gap-2 ml-auto">
          <BotonDescargar<Disfraz>
            titulo="Inventario de disfraces"
            nombreArchivo="inventario"
            filtros={[
              search && `Búsqueda: ${search}`,
              categoriaFilter && `Categoría: ${CATS_EXP.find((c) => c.value === categoriaFilter)?.label ?? categoriaFilter}`,
              estadoAlquilerFilter && `Estado: ${EST_EXP.find((e) => e.value === estadoAlquilerFilter)?.label ?? estadoAlquilerFilter}`,
              talla && `Talla: ${talla}`,
              ubicacionFilter && `Ubicación: ${cuartos.find((u) => u.id === ubicacionFilter)?.path ?? ""}`,
              subcategoriasFilter.length > 0 && `Subcategorías: ${subcategoriasFilter.join(", ")}`,
              estadoAlquilerFilter !== "de_baja" && (soloActivos ? "Solo activos" : "Incluye inactivos"),
            ].filter(Boolean).join(" · ")}
            obtenerFilas={() => traerTodo((p, ps) => fetchDisfraces({
              page: p, pageSize: ps, search: search || undefined, categoria: categoriaFilter,
              estadoAlquiler: estadoAlquilerFilter, talla: talla || undefined,
              ubicacionId: ubicacionFilter || undefined,
              subcategoriasIn: subcategoriasFilter.length > 0 ? subcategoriasFilter : undefined,
              soloActivos, sortBy, sortDir,
            }))}
            columnas={[
              { header: "SKU", valor: (d) => d.sku },
              { header: "Nombre", valor: (d) => d.nombre },
              { header: "Categoría", valor: (d) => CATS_EXP.find((c) => c.value === d.categoria)?.label ?? d.categoria },
              { header: "Subcategorías", valor: (d) => ((d as any).subcategorias ?? []).join(", ") },
              { header: "Talla", valor: (d) => d.talla ?? "" },
              { header: "Temporada", valor: (d) => d.temporada ?? "" },
              { header: "Estado", valor: (d) => d.activo === false ? "DE BAJA" : (EST_EXP.find((e) => e.value === (d as any).estado_alquiler)?.label ?? (d as any).estado_alquiler ?? "") },
              { header: "Ubicación", valor: (d) => (d as any).ubicaciones?.path ?? "Sin asignar" },
              { header: "Precio (S/)", valor: (d) => (d as any).precio_alquiler ?? null },
              { header: "Registrado por", valor: (d) => (d as any).created_by_profile?.nombre_completo ?? "" },
            ]}
          />
          {hasFilters && (
            <Button variant="ghost" size="sm" onClick={resetFilters} className="text-xs text-muted-foreground">
              Limpiar filtros
            </Button>
          )}
          <Tooltip>
            <TooltipTrigger asChild>
              <span>
                <Switch id="activos" checked={soloActivos} onCheckedChange={(v) => { setSoloActivos(v); setPage(0); }} />
              </span>
            </TooltipTrigger>
          </Tooltip>
          <Label htmlFor="activos" className={cn("text-sm cursor-pointer whitespace-nowrap", "text-muted-foreground")}>Solo activos</Label>
        </div>
      </div>

      {/* Error state */}
      {isError && (
        <div className="rounded-lg border border-destructive/30 bg-destructive/5 p-6 flex items-center gap-4">
          <AlertTriangle className="h-8 w-8 text-destructive shrink-0" />
          <div>
            <p className="font-medium text-destructive">Error al cargar inventario</p>
            <p className="text-sm text-muted-foreground mt-1">{(error as Error)?.message || "Intenta recargar la página"}</p>
          </div>
        </div>
      )}

      {/* Table */}
      {!isError && (
        <div className="rounded-lg border bg-card overflow-hidden">
          <div className="overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow className="bg-muted/50">
                  <TableHead className="w-[52px]" />
                  <TableHead className="w-[110px]">
                    <SortableHeader label="SKU" column="sku" currentSort={sortBy} currentDir={sortDir} onSort={handleSort} />
                  </TableHead>
                  <TableHead className="min-w-[180px]">
                    <SortableHeader label="Nombre" column="nombre" currentSort={sortBy} currentDir={sortDir} onSort={handleSort} />
                  </TableHead>
                  <TableHead className="w-[100px]">
                    <SortableHeader label="Disfraz" column="categoria" currentSort={sortBy} currentDir={sortDir} onSort={handleSort} />
                  </TableHead>
                  <TableHead className="w-[80px]">
                    <SortableHeader label="Talla" column="talla" currentSort={sortBy} currentDir={sortDir} onSort={handleSort} />
                  </TableHead>
                  <TableHead className="w-[120px]">
                    <SortableHeader label="Estado" column="estado_alquiler" currentSort={sortBy} currentDir={sortDir} onSort={handleSort} />
                  </TableHead>
                  <TableHead className="w-[180px]">Ubicación</TableHead>
                  <TableHead className="w-[130px]">Registrado por</TableHead>
                  <TableHead className="w-[120px] text-right">Acciones</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {isLoading ? (
                  Array.from({ length: 8 }).map((_, i) => (
                    <TableRow key={i}>
                      <TableCell><Skeleton className="h-8 w-8 rounded" /></TableCell>
                      <TableCell><Skeleton className="h-4 w-20" /></TableCell>
                      <TableCell><Skeleton className="h-4 w-36" /></TableCell>
                      <TableCell><Skeleton className="h-4 w-16" /></TableCell>
                      <TableCell><Skeleton className="h-4 w-10" /></TableCell>
                      <TableCell><Skeleton className="h-5 w-20 rounded-full" /></TableCell>
                      <TableCell><Skeleton className="h-4 w-28" /></TableCell>
                      <TableCell><Skeleton className="h-4 w-20" /></TableCell>
                      <TableCell><Skeleton className="h-4 w-20" /></TableCell>
                    </TableRow>
                  ))
                ) : data?.data.length === 0 ? (
                  <TableRow>
                    <TableCell colSpan={9} className="h-40 text-center">
                      <div className="flex flex-col items-center gap-3 text-muted-foreground">
                        <Package className="h-10 w-10" />
                        <div>
                          <p className="font-medium">No se encontraron disfraces</p>
                          {hasFilters && (
                            <p className="text-xs mt-1">
                              Intenta ajustar los filtros o{" "}
                              <button onClick={resetFilters} className="text-primary underline">limpiarlos</button>
                            </p>
                          )}
                        </div>
                      </div>
                    </TableCell>
                  </TableRow>
                ) : (
                  data?.data.map((d, rowIdx) => (
                    <TableRow
                      key={d.id}
                      className={cn(
                        "group transition-colors",
                        !d.activo && "opacity-60"
                      )}
                    >
                      {/* Thumbnail (click to open full detail) */}
                      <TableCell className="pr-0">
                        {d.imagen_url ? (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setDetailDisfraz(d);
                            }}
                            className="block h-10 w-10 md:h-8 md:w-8 rounded overflow-hidden bg-muted hover:ring-2 hover:ring-primary/40 transition-all"
                            title="Ver detalle"
                          >
                            <img
                              src={thumbUrl(d.imagen_url, 80)}
                              alt={d.nombre}
                              width={80}
                              height={80}
                              decoding="async"
                              className="h-full w-full object-cover opacity-0 transition-opacity duration-200 data-[loaded=true]:opacity-100"
                              loading={rowIdx < 8 ? "eager" : "lazy"}
                              // @ts-expect-error fetchpriority es válido en HTML
                              fetchpriority={rowIdx < 8 ? "high" : "auto"}
                              onLoad={(e) => e.currentTarget.setAttribute("data-loaded", "true")}
                            />
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setDetailDisfraz(d);
                            }}
                            className="h-10 w-10 md:h-8 md:w-8 rounded bg-muted/60 flex items-center justify-center hover:ring-2 hover:ring-primary/40 transition-all"
                            title="Ver detalle"
                          >
                            <ImageIcon className="h-3.5 w-3.5 text-muted-foreground/40" />
                          </button>
                        )}
                      </TableCell>


                      <TableCell className="font-mono text-xs">{d.sku}</TableCell>

                      <TableCell>
                        <p className="font-medium text-sm truncate max-w-[250px]">{d.nombre}</p>
                        {(d.subcategorias?.length ?? 0) > 0 ? (
                          <p className="text-xs text-muted-foreground truncate max-w-[250px]" title={d.subcategorias.join(", ")}>
                            {d.subcategorias.join(" · ")}
                          </p>
                        ) : d.subcategoria ? (
                          <p className="text-xs text-muted-foreground truncate">{d.subcategoria}</p>
                        ) : null}
                      </TableCell>

                      <TableCell className="text-sm capitalize">{d.categoria}</TableCell>

                      <TableCell className="text-sm">{d.talla ?? "—"}</TableCell>

                      <TableCell>
                        <InlineStatusSelect
                          disfrazId={d.id}
                          currentStatus={d.activo ? ((d as any).estado_alquiler ?? "disponible") : "de_baja"}
                          onChangeStatus={handleInlineStatusChange}
                          readOnly={!canWrite || !d.activo}
                        />
                        {!d.activo && (d as any).estado_alquiler !== "de_baja" && (
                          <span className="block mt-1 text-[11px] font-medium text-destructive">
                            Revisar: baja con proceso abierto
                          </span>
                        )}
                      </TableCell>

                      <TableCell>
                        <span className="text-xs text-muted-foreground truncate block max-w-[170px]">
                          {d.ubicaciones?.path ?? "Sin asignar"}
                        </span>
                      </TableCell>

                      <TableCell>
                        <span className="text-xs text-muted-foreground truncate block max-w-[120px]">
                          {d.created_by_profile?.nombre_completo ?? "—"}
                        </span>
                      </TableCell>

                      {/* Actions */}
                      <TableCell>
                        <div className="flex items-center justify-end gap-1 opacity-100 md:opacity-0 md:group-hover:opacity-100 transition-opacity">
                          {canWrite && (
                            <Tooltip>
                              <TooltipTrigger asChild>
                                <Button
                                  variant="ghost" size="sm"
                                  className="h-9 w-9 md:h-7 md:w-7 p-0"
                                  onClick={(e) => { e.stopPropagation(); handleEdit(d); }}
                                >
                                  <Pencil className="h-4 w-4 md:h-3.5 md:w-3.5" />
                                </Button>
                              </TooltipTrigger>
                              <TooltipContent>Editar</TooltipContent>
                            </Tooltip>
                          )}

                          <Tooltip>
                            <TooltipTrigger asChild>
                              <Button
                                variant="ghost" size="sm"
                                className="h-9 w-9 md:h-7 md:w-7 p-0"
                                onClick={(e) => { e.stopPropagation(); setDetailDisfraz(d); }}
                              >
                                <Eye className="h-4 w-4 md:h-3.5 md:w-3.5" />
                              </Button>
                            </TooltipTrigger>
                            <TooltipContent>Ver detalle</TooltipContent>
                          </Tooltip>

                          {canWrite && d.activo && (
                            <Tooltip>
                              <TooltipTrigger asChild>
                                <Button
                                  variant="ghost" size="sm"
                                  className="h-9 w-9 md:h-7 md:w-7 p-0 text-destructive hover:text-destructive"
                                  onClick={(e) => { e.stopPropagation(); setDetailDisfraz(d); }}
                                >
                                  <Trash2 className="h-4 w-4 md:h-3.5 md:w-3.5" />
                                </Button>
                              </TooltipTrigger>
                              <TooltipContent>Dar de baja</TooltipContent>
                            </Tooltip>
                          )}
                        </div>
                      </TableCell>
                    </TableRow>
                  ))
                )}
              </TableBody>
            </Table>
          </div>
        </div>
      )}

      {/* Pagination */}
      {totalPages > 0 && (
        <div className="flex items-center justify-between">
          <p className="text-sm text-muted-foreground">
            Página {page + 1} de {totalPages.toLocaleString("es-PE")}
            {data?.count != null && (
              <span className="ml-2">· {data.count.toLocaleString("es-PE")} registros</span>
            )}
          </p>
          <div className="flex items-center gap-2">
            <Button variant="outline" size="sm" disabled={page === 0} onClick={() => setPage(0)}>
              Primera
            </Button>
            <Button variant="outline" size="sm" disabled={page === 0} onClick={() => setPage((p) => p - 1)}>
              <ChevronLeft className="h-4 w-4" />
            </Button>
            <span className="text-sm font-medium text-muted-foreground min-w-[60px] text-center">
              {page + 1} / {totalPages}
            </span>
            <Button variant="outline" size="sm" disabled={page >= totalPages - 1} onClick={() => setPage((p) => p + 1)}>
              <ChevronRight className="h-4 w-4" />
            </Button>
            <Button variant="outline" size="sm" disabled={page >= totalPages - 1} onClick={() => setPage(totalPages - 1)}>
              Última
            </Button>
          </div>
        </div>
      )}

      <DisfrazPedidoRapidoDialog open={pedidoOpen} onClose={() => setPedidoOpen(false)} />
      {isAdmin && <AjustePreciosDialog open={preciosOpen} onClose={() => setPreciosOpen(false)} />}
      <ImportarExcelDialog open={importOpen} onClose={() => setImportOpen(false)} />
      <CompletarDisfracesDialog open={completarOpen} onClose={() => setCompletarOpen(false)} />
      <DisfrazForm open={formOpen} onClose={() => { setFormOpen(false); setEditingDisfraz(null); }} disfraz={editingDisfraz} />
      <DisfrazDetail
        open={!!detailDisfraz || detailLoading} onClose={handleDetailClose} disfraz={detailDisfraz}
        loading={detailLoading}
        onEdit={handleEdit}
        onDelete={(id, reason) => softDelete.mutate({ id, reason })}
        onReactivate={(id) => reactivate.mutate(id)}
        onAmpliarFoto={(d) => setPreviewImage({ url: d.imagen_url!, sku: d.sku, nombre: d.nombre })}
        onNavigateSibling={async (h) => {
          setDetailLoading(true);
          const { data } = await supabase
            .from("disfraces")
            .select("*, ubicaciones(path, nombre)")
            .eq("id", h.id)
            .maybeSingle();
          if (data) setDetailDisfraz(data as unknown as Disfraz);
          setDetailLoading(false);
        }}
      />
      <SyncDriveDialog open={syncDriveOpen} onClose={() => setSyncDriveOpen(false)} />

      {/* Quick image preview from thumbnail click */}
      <Dialog open={!!previewImage} onOpenChange={(o) => !o && setPreviewImage(null)}>
        <DialogContent className="max-w-2xl p-4">
          <DialogHeader>
            <DialogTitle className="text-sm font-mono">
              {previewImage?.sku}
              <span className="text-muted-foreground font-sans font-normal ml-2">{previewImage?.nombre}</span>
            </DialogTitle>
          </DialogHeader>
          {previewImage && (
            <div className="flex items-center justify-center bg-muted/30 rounded-md overflow-hidden">
              <img
                src={previewImage.url}
                alt={previewImage.nombre}
                className="max-h-[70vh] w-auto object-contain"
              />
            </div>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
