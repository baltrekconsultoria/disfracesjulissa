import { useState, KeyboardEvent } from "react";
import { usePermissions } from "@/hooks/usePermissions";
import AppLayout from "@/components/layout/AppLayout";
import { useMovimientos, exportMovimientosCSV, MOVIMIENTO_TIPOS, ESTADO_LABELS, type MovimientoTipo } from "@/hooks/useMovimientos";
import { ESTADOS_ALQUILER } from "@/hooks/useDisfraces";
import { useDebounce } from "@/hooks/useDebounce";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Search, Download, ArrowUpRight, ArrowDownLeft, ArrowLeftRight, Wrench, ClipboardList } from "lucide-react";
import { format } from "date-fns";
import { es } from "date-fns/locale";
import { toast } from "sonner";
import { extractDisfrazIdFromScan } from "@/hooks/useScannerInput";
import CameraScanButton from "@/components/scanner/CameraScanButton";
import { supabase } from "@/integrations/supabase/client";

const TIPO_CONFIG: Record<string, { icon: React.ElementType; className: string; label: string }> = {
  salida: { icon: ArrowUpRight, className: "bg-destructive/10 text-destructive border-destructive/20", label: "Salida" },
  entrada: { icon: ArrowDownLeft, className: "bg-emerald-500/10 text-emerald-600 border-emerald-500/20", label: "Entrada" },
  transferencia: { icon: ArrowLeftRight, className: "bg-teal-500/10 text-teal-600 border-teal-500/20", label: "Transferencia" },
  envio_lavanderia: { icon: Wrench, className: "bg-blue-500/10 text-blue-600 border-blue-500/20", label: "Mantenimiento" },
  retorno_lavanderia: { icon: ArrowDownLeft, className: "bg-emerald-500/10 text-emerald-600 border-emerald-500/20", label: "Retorno Lav." },
  envio_taller: { icon: Wrench, className: "bg-blue-500/10 text-blue-600 border-blue-500/20", label: "Mantenimiento" },
  retorno_taller: { icon: ArrowDownLeft, className: "bg-emerald-500/10 text-emerald-600 border-emerald-500/20", label: "Retorno Taller" },
};

const ESTADO_BADGE: Record<string, string> = {
  disponible: "bg-emerald-500/10 text-emerald-600 border-emerald-500/20",
  alquilado: "bg-warning/10 text-warning border-warning/20",
  reservado: "bg-info/10 text-info border-info/20",
  devuelto: "bg-muted-foreground/10 text-muted-foreground border-muted-foreground/20",
  observado: "bg-[hsl(30,80%,50%)]/10 text-[hsl(30,80%,50%)] border-[hsl(30,80%,50%)]/20",
  perdido: "bg-destructive/10 text-destructive border-destructive/20",
  vencido: "bg-destructive/10 text-destructive border-destructive/20",
};

// Generate month options for the last 12 months
function getMonthOptions() {
  const options: { value: string; label: string }[] = [];
  const now = new Date();
  for (let i = 0; i < 12; i++) {
    const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
    const value = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
    const label = format(d, "MMMM yyyy", { locale: es });
    options.push({ value, label: label.charAt(0).toUpperCase() + label.slice(1) });
  }
  return options;
}

export default function Movimientos() {
  const { hasPermission } = usePermissions();
  const canWrite = hasPermission("movimientos", "write");
  const [page, setPage] = useState(0);
  const [tipoFilter, setTipoFilter] = useState<MovimientoTipo | "">("");
  const [estadoFilter, setEstadoFilter] = useState("");
  const [mesAnio, setMesAnio] = useState("");
  const [searchInput, setSearchInput] = useState("");
  const search = useDebounce(searchInput, 300);
  const [exporting, setExporting] = useState(false);

  const { data, isLoading } = useMovimientos({ page, pageSize: 20, tipo: tipoFilter, estadoAlquiler: estadoFilter, search, mesAnio });
  const monthOptions = getMonthOptions();

  const procesarScan = async (raw: string) => {
    const disfrazId = extractDisfrazIdFromScan(raw);
    if (!disfrazId) {
      toast.error("QR no reconocido");
      return;
    }
    try {
      const { data: disfraz } = await supabase
        .from("disfraces")
        .select("id, sku, nombre")
        .eq("id", disfrazId)
        .maybeSingle();
      if (disfraz) {
        setSearchInput(disfraz.sku);
        setPage(0);
        toast.success(`Filtrado por: ${disfraz.nombre} (${disfraz.sku})`);
      } else {
        toast.error("No se encontró el disfraz escaneado");
        setSearchInput("");
      }
    } catch {
      toast.error("Error al buscar el disfraz");
      setSearchInput("");
    }
  };

  const handleSearchKeyDown = async (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key !== "Enter" && e.key !== "Tab") return;
    const raw = (e.target as HTMLInputElement).value.trim();
    if (!raw) return;
    e.preventDefault();
    if (extractDisfrazIdFromScan(raw)) {
      await procesarScan(raw);
    }
  };

  const handleExport = async () => {
    setExporting(true);
    try {
      await exportMovimientosCSV({ tipo: tipoFilter, search, mesAnio });
      toast.success("CSV exportado");
    } catch (e: any) {
      toast.error("Error al exportar: " + e.message);
    } finally {
      setExporting(false);
    }
  };

  const totalPages = Math.ceil((data?.count ?? 0) / 20);

  return (
    <AppLayout>
      <div className="space-y-6">
        {/* Header */}
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-3">
            <ClipboardList className="h-6 w-6 text-primary" />
            <h1 className="text-2xl font-bold">Registro de Movimientos</h1>
          </div>
          {canWrite && (
            <Button variant="outline" onClick={handleExport} disabled={exporting}>
              <Download className="h-4 w-4 mr-2" />
              {exporting ? "Exportando..." : "Exportar CSV"}
            </Button>
          )}
        </div>

        {/* Search + Filters */}
        <div className="flex flex-col sm:flex-row gap-3">
          <div className="flex items-center gap-2 flex-1">
            <div className="relative flex-1">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
              <Input
                placeholder="Buscar por disfraz, SKU o escanear QR..."
                value={searchInput}
                onChange={(e) => { setSearchInput(e.target.value); setPage(0); }}
                onKeyDown={handleSearchKeyDown}
                autoFocus
                className="pl-10"
              />
            </div>
            <CameraScanButton onScan={(raw) => procesarScan(raw)} />
          </div>
          <Select value={tipoFilter || "all"} onValueChange={(v) => { setTipoFilter(v === "all" ? "" : v as MovimientoTipo); setPage(0); }}>
            <SelectTrigger className="w-48"><SelectValue placeholder="Todos los Tipos" /></SelectTrigger>
            <SelectContent>
              <SelectItem value="all">Todos los Tipos</SelectItem>
              {MOVIMIENTO_TIPOS.map((t) => <SelectItem key={t.value} value={t.value}>{t.label}</SelectItem>)}
            </SelectContent>
          </Select>
          <Select value={estadoFilter || "all"} onValueChange={(v) => { setEstadoFilter(v === "all" ? "" : v); setPage(0); }}>
            <SelectTrigger className="w-48"><SelectValue placeholder="Todos los Estados" /></SelectTrigger>
            <SelectContent>
              <SelectItem value="all">Todos los Estados</SelectItem>
              {ESTADOS_ALQUILER.map((e) => <SelectItem key={e.value} value={e.value}>{e.label}</SelectItem>)}
            </SelectContent>
          </Select>
          <Select value={mesAnio || "all"} onValueChange={(v) => { setMesAnio(v === "all" ? "" : v); setPage(0); }}>
            <SelectTrigger className="w-52"><SelectValue placeholder="Todos los Meses" /></SelectTrigger>
            <SelectContent>
              <SelectItem value="all">Todos los Meses</SelectItem>
              {monthOptions.map((m) => <SelectItem key={m.value} value={m.value}>{m.label}</SelectItem>)}
            </SelectContent>
          </Select>
        </div>

        {/* Table */}
        <div className="border rounded-lg">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>FECHA/HORA</TableHead>
                <TableHead>TIPO</TableHead>
                <TableHead>DISFRAZ</TableHead>
                <TableHead>ORIGEN</TableHead>
                <TableHead>DESTINO</TableHead>
                <TableHead>USUARIO</TableHead>
                <TableHead>ESTADO FINAL</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {isLoading ? (
                <TableRow><TableCell colSpan={7} className="text-center py-8 text-muted-foreground">Cargando...</TableCell></TableRow>
              ) : data?.data.length === 0 ? (
                <TableRow><TableCell colSpan={7} className="text-center py-8 text-muted-foreground">Sin movimientos registrados</TableCell></TableRow>
              ) : (
                data?.data.map((m) => {
                  const tipoConf = TIPO_CONFIG[m.tipo] || { icon: ArrowLeftRight, className: "", label: m.tipo };
                  const TipoIcon = tipoConf.icon;
                  const estadoKey = m.disfraces?.estado_alquiler || "";
                  return (
                    <TableRow key={m.id}>
                      <TableCell className="text-sm whitespace-nowrap">
                        {format(new Date(m.created_at), "dd/MM/yy HH:mm", { locale: es })}
                      </TableCell>
                      <TableCell>
                        <Badge variant="outline" className={`gap-1 ${tipoConf.className}`}>
                          <TipoIcon className="h-3 w-3" />
                          {tipoConf.label}
                        </Badge>
                      </TableCell>
                      <TableCell>
                        <div>
                          <div className="font-medium text-sm">{m.disfraces?.nombre || "—"}</div>
                          <div className="text-xs text-muted-foreground">{m.disfraces?.sku || ""}</div>
                        </div>
                      </TableCell>
                      <TableCell className="text-sm text-muted-foreground">{m.ubicacion_origen?.nombre || "—"}</TableCell>
                      <TableCell className="text-sm text-muted-foreground">{m.ubicacion_destino?.nombre || "—"}</TableCell>
                      <TableCell className="text-sm text-muted-foreground">{m.profiles?.nombre_completo || "—"}</TableCell>
                      <TableCell>
                        {estadoKey ? (
                          <Badge variant="outline" className={ESTADO_BADGE[estadoKey] || ""}>
                            {ESTADO_LABELS[estadoKey] || estadoKey}
                          </Badge>
                        ) : "—"}
                      </TableCell>
                    </TableRow>
                  );
                })
              )}
            </TableBody>
          </Table>
        </div>

        {/* Pagination */}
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
