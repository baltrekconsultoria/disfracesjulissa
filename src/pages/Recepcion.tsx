import { useState } from "react";
import { BotonDescargar } from "@/components/common/BotonDescargar";
import { traerTodo } from "@/lib/exportar";
import { COLUMNAS_RECEPCION } from "@/lib/exportColumnas";
import { fetchAlquileres, type AlquilerFetchParams } from "@/hooks/useAlquileres";
import { usePermissions } from "@/hooks/usePermissions";
import AppLayout from "@/components/layout/AppLayout";
import { useAlquileres, useDevolucionAlquiler, useIngresoSinContrato, ALQUILER_ESTADOS, type AlquilerEstado, type PiezaInspeccion } from "@/hooks/useAlquileres";
import { type OrdenPrioridad, PRIORIDADES } from "@/lib/prioridad";
import { extractDisfrazIdFromScan } from "@/hooks/useScannerInput";
import CameraScanButton from "@/components/scanner/CameraScanButton";
import { usePiezasByDisfraz } from "@/hooks/useLavanderia";
import PiezasChecklist from "@/components/recepcion/PiezasChecklist";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Calendar } from "@/components/ui/calendar";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { ClipboardCheck, Search, CalendarIcon, PackageCheck, User, Clock, Info, X, ArrowUp, ArrowDown, ArrowUpDown } from "lucide-react";
import { format } from "date-fns";
import { es } from "date-fns/locale";
import { cn } from "@/lib/utils";
import { fmtFechaCalendario } from "@/lib/fechas";
import { supabase } from "@/integrations/supabase/client";
import { toast } from "sonner";
import { useQuery } from "@tanstack/react-query";

const ESTADO_COLORS: Record<string, string> = {
  reservado: "bg-info/10 text-info border-info/20",
  activo: "bg-warning/10 text-warning border-warning/20",
  devuelto: "bg-success/10 text-success border-success/20",
  observado: "bg-[hsl(30,80%,50%)]/10 text-[hsl(30,80%,50%)] border-[hsl(30,80%,50%)]/20",
  vencido: "bg-destructive/10 text-destructive border-destructive/20",
  perdido: "bg-destructive/10 text-destructive border-destructive/20",
};

const ESTADO_DISFRAZ_LABELS: Record<string, string> = {
  disponible: "Disponible",
  alquilado: "Alquilado",
  reservado: "Reservado",
  devuelto: "Devuelto",
  observado: "Observado",
  perdido: "Perdido",
  vencido: "Vencido",
};

// Search active rentals by SKU or by client DNI.
// If none found, also return latest closed rental + disfraz info.
function useAlquilerActivoPorSKU(termino: string) {
  return useQuery({
    queryKey: ["alquiler-activo-busqueda", termino],
    enabled: termino.length >= 2,
    queryFn: async () => {
      // 1. Buscar disfraces por SKU
      const { data: disfracesPorSku } = await supabase
        .from("disfraces")
        .select("id, sku, nombre, talla, categoria, estado_alquiler")
        .ilike("sku", `%${termino}%`)
        .limit(10);

      // 2. Buscar clientes por DNI (solo dígitos)
      const esNumerico = /^\d+$/.test(termino);
      let disfrazIdsPorCliente: string[] = [];
      if (esNumerico) {
        const { data: clientes } = await supabase
          .from("clientes")
          .select("id")
          .ilike("dni", `%${termino}%`)
          .limit(20);
        const clienteIds = (clientes ?? []).map((c) => c.id);
        if (clienteIds.length > 0) {
          const { data: alqDeClientes } = await supabase
            .from("alquileres")
            .select("disfraz_id")
            .in("cliente_id", clienteIds);
          disfrazIdsPorCliente = Array.from(
            new Set((alqDeClientes ?? []).map((a: any) => a.disfraz_id).filter(Boolean))
          );
        }

        // 2b. Buscar por documento dejado como garantía (propio o de un tercero titular)
        const { data: alqPorGarantia } = await supabase
          .from("alquileres")
          .select("disfraz_id")
          .or(`garantia_doc.ilike.%${termino}%,garantia_titular_doc_numero.ilike.%${termino}%`);
        const idsPorGarantia = (alqPorGarantia ?? []).map((a: any) => a.disfraz_id).filter(Boolean);
        if (idsPorGarantia.length > 0) {
          disfrazIdsPorCliente = Array.from(new Set([...disfrazIdsPorCliente, ...idsPorGarantia]));
        }
      }

      // 3. Cargar disfraces de clientes coincidentes (si no estaban ya)
      const idsConocidos = new Set((disfracesPorSku ?? []).map((d) => d.id));
      const idsFaltantes = disfrazIdsPorCliente.filter((id) => !idsConocidos.has(id));
      let disfracesPorCliente: any[] = [];
      if (idsFaltantes.length > 0) {
        const { data: extra } = await supabase
          .from("disfraces")
          .select("id, sku, nombre, talla, categoria, estado_alquiler")
          .in("id", idsFaltantes);
        disfracesPorCliente = extra ?? [];
      }

      const disfraces = [...(disfracesPorSku ?? []), ...disfracesPorCliente];
      if (disfraces.length === 0) return { activos: [], inactivos: [] };

      const ids = disfraces.map((d) => d.id);

      const { data: alquileres } = await supabase
        .from("alquileres")
        .select("*, contratos(cliente_nombre_snapshot, cliente_dni_snapshot, cliente_telefono_snapshot)")
        .in("disfraz_id", ids)
        .in("estado", ["activo", "reservado"]);

      const activos = (alquileres ?? []).map((a) => {
        const disfraz = disfraces.find((d) => d.id === a.disfraz_id);
        return { ...a, disfraz };
      });

      const idsConActivo = new Set(activos.map((a) => a.disfraz_id));
      const disfracesSinActivo = disfraces.filter((d) => !idsConActivo.has(d.id));

      let inactivos: any[] = [];
      if (disfracesSinActivo.length > 0) {
        const { data: ultimos } = await supabase
          .from("alquileres")
          .select("*, contratos(cliente_nombre_snapshot, cliente_dni_snapshot, cliente_telefono_snapshot)")
          .in("disfraz_id", disfracesSinActivo.map((d) => d.id))
          .order("updated_at", { ascending: false });

        const map = new Map<string, any>();
        (ultimos ?? []).forEach((a: any) => {
          if (!map.has(a.disfraz_id)) map.set(a.disfraz_id, a);
        });
        inactivos = disfracesSinActivo.map((d) => ({
          disfraz: d,
          ultimoAlquiler: map.get(d.id) || null,
        }));
      }

      return { activos, inactivos };
    },
  });
}

const ESTADO_INACTIVO_MENSAJE: Record<string, (fecha: string) => string> = {
  observado: (f) => `Devuelto con observaciones el ${f}. Pendiente de inspección.`,
  devuelto: (f) => `Devuelto el ${f}. En proceso de Lavandería.`,
  perdido: (f) => `Marcado como perdido el ${f}.`,
  vencido: (f) => `Alquiler vencido (${f}).`,
};

export default function Recepcion() {
  const { hasPermission } = usePermissions();
  const canWrite = hasPermission("recepcion", "write");
  const [categoriaFilter, setCategoriaFilter] = useState<"vestuario" | "muñeco">("vestuario");
  const [page, setPage] = useState(0);
  const [estadoFilter, setEstadoFilter] = useState<AlquilerEstado | "">("activo");
  type CampoOrden = "fecha_devuelve" | "fecha_recoge" | "fecha_devolucion_real";
  const [orden, setOrden] = useState<{ campo: CampoOrden; asc: boolean }>({ campo: "fecha_devuelve", asc: true });
  const [searchSKU, setSearchSKU] = useState("");
  const [selectedAlquiler, setSelectedAlquiler] = useState<any | null>(null);
  const [fechaDevolucion, setFechaDevolucion] = useState<Date>(new Date());
  const [comentarios, setComentarios] = useState("");
  const [tieneIncidencia, setTieneIncidencia] = useState(false);
  const [observacionIncidencia, setObservacionIncidencia] = useState("");
  const [piezasInspeccion, setPiezasInspeccion] = useState<PiezaInspeccion[]>([]);
  const [cobroAdicional, setCobroAdicional] = useState<number | null>(null);
  const [disfrazEscaneado, setDisfrazEscaneado] = useState<{ disfraz: any; alquilerActivo: any | null; ultimoAlquiler: any | null } | null>(null);
  const [prioridad, setPrioridad] = useState<OrdenPrioridad>("media");

  // Fechas calendario pactadas en el contrato. No convertirlas a Date: la medianoche
  // UTC retrocede un día en Perú. No sustituirlas con timestamps operativos.
  const salidaPactada = (a: any): string | null => a?.fecha_recoge ?? null;
  const devEsperada = (a: any): string | null => a?.fecha_devuelve ?? null;

  const { data: resultados } = useAlquilerActivoPorSKU(searchSKU);
  // Estados pendientes de recepción: ordenar por devolución esperada (lo más próximo primero).
  // Estados ya recibidos: ordenar por fecha real de devolución (lo último recibido primero).
  const estadoActual = estadoFilter || "activo";
  const esPendienteRecepcion = ["activo", "reservado", "vencido"].includes(estadoActual);
  // Si el orden guardado no corresponde al tipo de lista, usar el predeterminado.
  const ordenActivo = esPendienteRecepcion
    ? (orden.campo === "fecha_devolucion_real" ? { campo: "fecha_devuelve" as CampoOrden, asc: true } : orden)
    : (orden.campo !== "fecha_devolucion_real" ? { campo: "fecha_devolucion_real" as CampoOrden, asc: false } : orden);
  const paramsHistorial: Omit<AlquilerFetchParams, "page" | "pageSize"> = {
    estado: estadoActual,
    categoria: categoriaFilter,
    orderBy: ordenActivo.campo === "fecha_devolucion_real"
      ? [{ column: "fecha_devolucion_real", ascending: ordenActivo.asc, nullsFirst: false }]
      : [
          { column: ordenActivo.campo, ascending: ordenActivo.asc, nullsFirst: false },
          { column: ordenActivo.campo === "fecha_devuelve" ? "fecha_recoge" : "fecha_devuelve", ascending: ordenActivo.asc, nullsFirst: false },
          { column: "numero_contrato", ascending: true, nullsFirst: false },
        ],
  };
  const { data: historial, isLoading } = useAlquileres({ page, pageSize: 15, ...paramsHistorial });
  const cambiarOrden = (campo: CampoOrden) => {
    setOrden((o) => (o.campo === campo ? { campo, asc: !o.asc } : { campo, asc: campo !== "fecha_devolucion_real" }));
    setPage(0);
  };
  const EncabezadoOrden = ({ campo, label }: { campo: CampoOrden; label: string }) => {
    const activo = ordenActivo.campo === campo;
    const Icono = !activo ? ArrowUpDown : ordenActivo.asc ? ArrowUp : ArrowDown;
    return (
      <TableHead aria-sort={activo ? (ordenActivo.asc ? "ascending" : "descending") : "none"}>
        <button
          type="button"
          onClick={() => cambiarOrden(campo)}
          className={cn(
            "inline-flex items-center gap-1 -ml-1 px-1 py-0.5 rounded-md transition-colors hover:text-foreground",
            activo ? "text-foreground font-semibold" : "text-muted-foreground"
          )}
          title="Toca para cambiar el orden"
        >
          {label}
          <Icono className={cn("h-3.5 w-3.5", !activo && "opacity-40")} />
        </button>
      </TableHead>
    );
  };
  const devolucion = useDevolucionAlquiler();
  const ingresoSinContrato = useIngresoSinContrato();

  // Load piezas for selected alquiler's disfraz
  const { data: piezas, isLoading: loadingPiezas } = usePiezasByDisfraz(selectedAlquiler?.disfraz_id ?? null);

  const handleSelectAlquiler = (alquiler: any) => {
    setSelectedAlquiler(alquiler);
    setDisfrazEscaneado(null);
    // Preservar searchSKU para que al volver desde recepción la lista del cliente se mantenga
    setPiezasInspeccion([]);
    setCobroAdicional(null);
    setTieneIncidencia(false);
    setObservacionIncidencia("");
    setPrioridad("media");
  };

  const procesarEscaneoDisfraz = async (scannedId: string) => {
    const { data: disfraz } = await supabase
      .from("disfraces")
      .select("id, sku, nombre, estado_alquiler, talla, categoria")
      .eq("id", scannedId)
      .maybeSingle();
    if (!disfraz) {
      toast.error("Disfraz no encontrado.");
      setSearchSKU("");
      return;
    }
    const { data: alquileres } = await supabase
      .from("alquileres")
      .select("*, contratos(cliente_nombre_snapshot, cliente_dni_snapshot, cliente_telefono_snapshot)")
      .eq("disfraz_id", scannedId)
      .in("estado", ["activo", "reservado"])
      .limit(1);
    const alquilerActivo = alquileres && alquileres.length > 0 ? { ...alquileres[0], disfraz } : null;
    let ultimoAlquiler = null;
    if (!alquilerActivo) {
      const { data: ultimo } = await supabase
        .from("alquileres")
        .select("*, contratos(cliente_nombre_snapshot, cliente_dni_snapshot, cliente_telefono_snapshot)")
        .eq("disfraz_id", scannedId)
        .order("updated_at", { ascending: false })
        .limit(1);
      ultimoAlquiler = ultimo?.[0] || null;
    }
    setDisfrazEscaneado({ disfraz, alquilerActivo, ultimoAlquiler });
    setSearchSKU("");
  };


  const handleInspeccionChange = (inspeccion: PiezaInspeccion[], cobro: number | null) => {
    setPiezasInspeccion(inspeccion);
    setCobroAdicional(cobro);
  };

  const handleRegistrarIngreso = async () => {
    if (!selectedAlquiler) return;
    if (selectedAlquiler.__sinContrato) {
      await ingresoSinContrato.mutateAsync({
        disfrazId: selectedAlquiler.disfraz_id,
        comentarios,
        piezasInspeccion: piezasInspeccion.length > 0 ? piezasInspeccion : undefined,
        prioridad,
      });
    } else {
      await devolucion.mutateAsync({
        id: selectedAlquiler.id,
        disfrazId: selectedAlquiler.disfraz_id,
        fechaDevolucionReal: fechaDevolucion.toISOString(),
        comentarios,
        piezasInspeccion: piezasInspeccion.length > 0 ? piezasInspeccion : undefined,
        cobroAdicional,
        prioridad,
        tieneIncidencias: tieneIncidencia,
        observacionIncidencia,
      });
    }
    setSelectedAlquiler(null);
    setComentarios("");
    setTieneIncidencia(false);
    setObservacionIncidencia("");
    setFechaDevolucion(new Date());
    setPiezasInspeccion([]);
    setCobroAdicional(null);
    setPrioridad("media");
  };

  const totalPages = Math.ceil((historial?.count ?? 0) / 15);

  return (
    <AppLayout>
      <div className="space-y-6">
        {/* Header */}
        <div className="flex items-center gap-3">
          <ClipboardCheck className="h-6 w-6 text-primary" />
          <h1 className="text-2xl font-bold">Recepción</h1>
        </div>

        {/* Reception Form */}
        {canWrite && (
        <Card className="border-primary/20">
          <CardHeader className="pb-3">
            <CardTitle className="text-lg flex items-center gap-2">
              <PackageCheck className="h-5 w-5" />
              Registrar Ingreso de Devolución
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            {!selectedAlquiler ? (
              <div>
                <Label>Buscar por SKU, documento del cliente o de la garantía (DNI / CE / RUC), o escanear QR</Label>
                <div className="flex items-center gap-2">
                  <div className="relative flex-1">
                    <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                    <Input
                      placeholder="Escanee QR, ingrese SKU, documento del cliente o DNI de garantía..."
                      value={searchSKU}
                      autoFocus
                      onChange={(e) => {
                        setSearchSKU(e.target.value);
                        setDisfrazEscaneado(null);
                      }}
                      onKeyDown={async (e) => {
                        if (e.key !== "Enter" && e.key !== "Tab") return;
                        e.preventDefault();
                        const raw = (e.target as HTMLInputElement).value;
                        const scannedId = extractDisfrazIdFromScan(raw);
                        if (scannedId) {
                          await procesarEscaneoDisfraz(scannedId);
                        } else if (resultados && resultados.activos.length === 1) {
                          handleSelectAlquiler(resultados.activos[0]);
                        }
                      }}
                      className="pl-10"
                    />
                  </div>
                  <CameraScanButton
                    onScan={async (raw) => {
                      const id = extractDisfrazIdFromScan(raw);
                      if (!id) { toast.error("QR no reconocido"); return; }
                      await procesarEscaneoDisfraz(id);
                    }}
                  />
                </div>

                {/* Info card for scanned disfraz */}
                {disfrazEscaneado && (
                  <div className={`mt-3 border rounded-lg p-4 space-y-3 ${disfrazEscaneado.alquilerActivo ? "border-warning/30 bg-warning/5" : "border-info/30 bg-info/5"}`}>
                    <div className="flex justify-between items-start">
                      <div className={`flex items-center gap-2 ${disfrazEscaneado.alquilerActivo ? "text-warning" : "text-info"}`}>
                        <Info className="h-4 w-4" />
                        <span className="font-medium text-sm">
                          {disfrazEscaneado.alquilerActivo ? "Disfraz con alquiler activo" : "Disfraz sin alquiler activo"}
                        </span>
                      </div>
                      <Button variant="ghost" size="icon" className="h-6 w-6" onClick={() => setDisfrazEscaneado(null)}>
                        <X className="h-3.5 w-3.5" />
                      </Button>
                    </div>
                    <div className="space-y-1">
                      <p className="font-semibold text-sm">
                        {disfrazEscaneado.disfraz.sku} — {disfrazEscaneado.disfraz.nombre}
                      </p>
                      <div className="flex flex-wrap gap-2 text-xs text-muted-foreground">
                        {disfrazEscaneado.disfraz.talla && <span>Talla: {disfrazEscaneado.disfraz.talla}</span>}
                        {disfrazEscaneado.disfraz.categoria && <span>· {disfrazEscaneado.disfraz.categoria}</span>}
                        <span>· Estado: <span className="font-medium text-foreground">{ESTADO_DISFRAZ_LABELS[disfrazEscaneado.disfraz.estado_alquiler] || disfrazEscaneado.disfraz.estado_alquiler}</span></span>
                      </div>
                    </div>

                    {disfrazEscaneado.alquilerActivo && (
                      <div className="border-t border-warning/20 pt-2 space-y-2">
                        <p className="text-xs font-medium text-muted-foreground">Alquiler activo:</p>
                        <div className="flex items-center gap-2">
                          <Badge variant="outline" className={ESTADO_COLORS[disfrazEscaneado.alquilerActivo.estado] || ""}>
                            {ALQUILER_ESTADOS.find((e) => e.value === disfrazEscaneado.alquilerActivo.estado)?.label || disfrazEscaneado.alquilerActivo.estado}
                          </Badge>
                          <span className="text-xs text-muted-foreground">
                            Cliente: {disfrazEscaneado.alquilerActivo.contratos?.cliente_nombre_snapshot}
                            {disfrazEscaneado.alquilerActivo.contratos?.cliente_telefono_snapshot && ` · Tel: ${disfrazEscaneado.alquilerActivo.contratos.cliente_telefono_snapshot}`}
                          </span>
                        </div>
                        <div className="text-xs text-muted-foreground">
                          Salida: {fmtFechaCalendario(salidaPactada(disfrazEscaneado.alquilerActivo))}
                          {devEsperada(disfrazEscaneado.alquilerActivo) && (
                            <span> · Dev. esperada: {fmtFechaCalendario(devEsperada(disfrazEscaneado.alquilerActivo))}</span>
                          )}
                        </div>
                        <Button
                          className="w-full mt-1"
                          size="sm"
                          onClick={() => handleSelectAlquiler(disfrazEscaneado.alquilerActivo)}
                        >
                          <PackageCheck className="h-4 w-4 mr-2" />
                          Registrar Devolución
                        </Button>
                      </div>
                    )}

                    {!disfrazEscaneado.alquilerActivo && disfrazEscaneado.ultimoAlquiler && (
                      <div className="border-t border-info/20 pt-2 space-y-1">
                        <p className="text-xs font-medium text-muted-foreground">Último alquiler:</p>
                        <div className="flex items-center gap-2">
                          <Badge variant="outline" className={ESTADO_COLORS[disfrazEscaneado.ultimoAlquiler.estado] || ""}>
                            {ALQUILER_ESTADOS.find((e) => e.value === disfrazEscaneado.ultimoAlquiler.estado)?.label || disfrazEscaneado.ultimoAlquiler.estado}
                          </Badge>
                          <span className="text-xs text-muted-foreground">
                            {disfrazEscaneado.ultimoAlquiler.contratos?.cliente_nombre_snapshot}
                            {disfrazEscaneado.ultimoAlquiler.fecha_devolucion_real
                              ? ` · Devuelto: ${format(new Date(disfrazEscaneado.ultimoAlquiler.fecha_devolucion_real), "dd/MM/yyyy", { locale: es })}`
                              : ` · Salida: ${format(new Date(disfrazEscaneado.ultimoAlquiler.fecha_salida), "dd/MM/yyyy", { locale: es })}`
                            }
                          </span>
                        </div>
                      </div>
                    )}
                    {!disfrazEscaneado.alquilerActivo && !disfrazEscaneado.ultimoAlquiler && (
                      <p className="text-xs text-muted-foreground">Este disfraz no tiene historial de alquileres.</p>
                    )}

                    {!disfrazEscaneado.alquilerActivo && (
                      <Button
                        className="w-full mt-1"
                        size="sm"
                        variant="secondary"
                        onClick={() =>
                          handleSelectAlquiler({
                            __sinContrato: true,
                            id: null,
                            disfraz_id: disfrazEscaneado.disfraz.id,
                            disfraz: disfrazEscaneado.disfraz,
                            clientes: null,
                          })
                        }
                      >
                        <PackageCheck className="h-4 w-4 mr-2" />
                        Registrar ingreso sin contrato
                      </Button>
                    )}
                  </div>
                )}

                {resultados && resultados.activos.length > 0 && searchSKU && (() => {
                  const esDni = /^\d{6,}$/.test(searchSKU.trim());
                  if (esDni) {
                    // Agrupar por cliente cuando se busca por DNI
                    const grupos = new Map<string, { cliente: any; items: any[] }>();
                    resultados.activos.forEach((r: any) => {
                      const key = r.cliente_id || "sin-cliente";
                      if (!grupos.has(key)) grupos.set(key, { cliente: r.clientes, items: [] });
                      grupos.get(key)!.items.push(r);
                    });
                    return (
                      <div className="space-y-3 mt-2">
                        {Array.from(grupos.values()).map((g, idx) => (
                          <div key={idx} className="border rounded-lg overflow-hidden">
                            <div className="bg-primary/5 border-b px-4 py-2 flex items-center justify-between">
                              <div className="flex items-center gap-2">
                                <User className="h-4 w-4 text-primary" />
                                <div>
                                  <p className="font-semibold text-sm">{g.cliente?.nombre || "Cliente"}</p>
                                  <p className="text-xs text-muted-foreground">
                                    {g.cliente?.dni && `Doc. ${g.cliente.dni}`}
                                    {g.cliente?.telefono && ` · Tel ${g.cliente.telefono}`}
                                  </p>
                                </div>
                              </div>
                              <Badge variant="outline" className="bg-warning/10 text-warning border-warning/20">
                                {g.items.length} pendiente{g.items.length === 1 ? "" : "s"}
                              </Badge>
                            </div>
                            <div className="divide-y">
                              {g.items.map((r: any) => (
                                <div key={r.id} className="flex items-center justify-between gap-3 px-4 py-3 hover:bg-muted/40 transition-colors">
                                  <div className="min-w-0 flex-1">
                                    <p className="font-medium text-sm truncate">{r.disfraz?.sku} — {r.disfraz?.nombre}</p>
                                    <p className="text-xs text-muted-foreground">
                                      {r.disfraz?.talla && `Talla ${r.disfraz.talla} · `}
                                      Salida: {fmtFechaCalendario(salidaPactada(r))}
                                      {devEsperada(r) && ` · Dev. esperada: ${fmtFechaCalendario(devEsperada(r))}`}
                                    </p>
                                    {(r.garantia_doc || r.garantia_titular_doc_numero) && (
                                      <p className="text-xs text-muted-foreground">
                                        Garantía: {r.garantia_doc || r.garantia_titular_doc_numero}
                                        {r.garantia_titular_nombre ? ` (${r.garantia_titular_nombre})` : ""}
                                      </p>
                                    )}
                                  </div>
                                  <Button size="sm" onClick={() => handleSelectAlquiler(r)}>
                                    <PackageCheck className="h-3.5 w-3.5 mr-1" />
                                    Recibir
                                  </Button>
                                </div>
                              ))}
                            </div>
                          </div>
                        ))}
                      </div>
                    );
                  }
                  return (
                    <div className="border rounded-md mt-2 max-h-48 overflow-y-auto divide-y">
                      {resultados.activos.map((r: any) => (
                        <button
                          key={r.id}
                          className="w-full text-left px-4 py-3 hover:bg-muted transition-colors"
                          onClick={() => handleSelectAlquiler(r)}
                        >
                          <div className="flex justify-between items-start">
                            <div>
                              <p className="font-medium text-sm">{r.disfraz?.sku} — {r.disfraz?.nombre}</p>
                               <p className="text-xs text-muted-foreground">Cliente: {r.contratos?.cliente_nombre_snapshot} {r.contratos?.cliente_dni_snapshot ? `(${r.contratos.cliente_dni_snapshot})` : ""}</p>
                            </div>
                            <Badge variant="outline" className={ESTADO_COLORS[r.estado]}>
                              {ALQUILER_ESTADOS.find((e) => e.value === r.estado)?.label}
                            </Badge>
                          </div>
                          <p className="text-xs text-muted-foreground mt-1">
                            Salida: {fmtFechaCalendario(salidaPactada(r))}
                            {devEsperada(r) && ` · Dev. esperada: ${fmtFechaCalendario(devEsperada(r))}`}
                          </p>
                          {(r.garantia_doc || r.garantia_titular_doc_numero) && (
                            <p className="text-xs text-muted-foreground">
                              Garantía: {r.garantia_doc || r.garantia_titular_doc_numero}
                              {r.garantia_titular_nombre ? ` (${r.garantia_titular_nombre})` : ""}
                            </p>
                          )}
                        </button>
                      ))}
                    </div>
                  );
                })()}


                {resultados && resultados.activos.length === 0 && resultados.inactivos.length > 0 && searchSKU.length >= 2 && (
                  <div className="border border-info/30 bg-info/5 rounded-lg mt-2 p-3 space-y-3">
                    <div className="flex items-center gap-2 text-info">
                      <Info className="h-4 w-4" />
                      <span className="font-medium text-sm">Sin alquiler activo · disfraz encontrado</span>
                    </div>
                    {resultados.inactivos.map((item: any) => {
                      const u = item.ultimoAlquiler;
                      const fecha = u?.fecha_devolucion_real
                        ? format(new Date(u.fecha_devolucion_real), "dd/MM/yyyy", { locale: es })
                        : u?.fecha_salida
                          ? format(new Date(u.fecha_salida), "dd/MM/yyyy", { locale: es })
                          : "";
                      const msg = u && ESTADO_INACTIVO_MENSAJE[u.estado]
                        ? ESTADO_INACTIVO_MENSAJE[u.estado](fecha)
                        : "Este disfraz no tiene historial de alquileres.";
                      return (
                        <div key={item.disfraz.id} className="space-y-1 border-t border-info/20 pt-2 first:border-t-0 first:pt-0">
                          <p className="font-semibold text-sm">
                            {item.disfraz.sku} — {item.disfraz.nombre}
                          </p>
                          <div className="flex flex-wrap gap-2 text-xs text-muted-foreground">
                            {item.disfraz.talla && <span>Talla: {item.disfraz.talla}</span>}
                            {item.disfraz.categoria && <span>· {item.disfraz.categoria}</span>}
                            <span>· Estado: <span className="font-medium text-foreground">{ESTADO_DISFRAZ_LABELS[item.disfraz.estado_alquiler] || item.disfraz.estado_alquiler}</span></span>
                          </div>
                          <p className="text-xs text-foreground/80">{msg}</p>
                           {u?.contratos?.cliente_nombre_snapshot && (
                             <p className="text-xs text-muted-foreground">Último cliente: {u.contratos.cliente_nombre_snapshot}{u.contratos.cliente_telefono_snapshot ? ` · Tel: ${u.contratos.cliente_telefono_snapshot}` : ""}</p>
                          )}
                          <Button
                            className="w-full mt-1"
                            size="sm"
                            variant="secondary"
                            onClick={() =>
                              handleSelectAlquiler({
                                __sinContrato: true,
                                id: null,
                                disfraz_id: item.disfraz.id,
                                disfraz: item.disfraz,
                                clientes: null,
                              })
                            }
                          >
                            <PackageCheck className="h-4 w-4 mr-2" />
                            Registrar ingreso sin contrato
                          </Button>
                        </div>
                      );
                    })}
                  </div>
                )}

                {resultados && resultados.activos.length === 0 && resultados.inactivos.length === 0 && searchSKU.length >= 2 && (
                  <p className="text-sm text-muted-foreground mt-2">No se encontraron disfraces ni alquileres para ese SKU o documento.</p>
                )}
              </div>
            ) : (
              <div className="space-y-4">

                {/* Selected rental card */}
                <div className="bg-muted/50 rounded-lg p-4 border space-y-2">
                  <div className="flex justify-between items-start">
                    <div>
                      <p className="font-semibold">{selectedAlquiler.disfraz?.sku} — {selectedAlquiler.disfraz?.nombre}</p>
                      {selectedAlquiler.__sinContrato ? (
                        <p className="text-sm text-info flex items-center gap-1 mt-1">
                          <Info className="h-3.5 w-3.5" /> Ingreso sin contrato — no se generará ningún alquiler
                        </p>
                      ) : (
                        <p className="text-sm text-muted-foreground flex items-center gap-1 mt-1">
                           <User className="h-3.5 w-3.5" /> {selectedAlquiler.contratos?.cliente_nombre_snapshot}
                           {selectedAlquiler.contratos?.cliente_telefono_snapshot && ` · Tel: ${selectedAlquiler.contratos.cliente_telefono_snapshot}`}
                        </p>
                      )}
                    </div>
                    <Button variant="ghost" size="sm" onClick={() => setSelectedAlquiler(null)}>Cambiar</Button>
                  </div>
                  {!selectedAlquiler.__sinContrato && (
                    <div className="flex gap-4 text-xs text-muted-foreground">
                      <span className="flex items-center gap-1"><Clock className="h-3 w-3" /> Salida: {fmtFechaCalendario(salidaPactada(selectedAlquiler))}</span>
                      {devEsperada(selectedAlquiler) && (
                        <span>Dev. esperada: {fmtFechaCalendario(devEsperada(selectedAlquiler))}</span>
                      )}
                      {selectedAlquiler.monto && <span>Monto: S/ {selectedAlquiler.monto}</span>}
                    </div>
                  )}
                </div>

                {/* Piezas checklist */}
                <PiezasChecklist
                  piezas={piezas || []}
                  loading={loadingPiezas}
                  onInspeccionChange={handleInspeccionChange}
                />

                {/* Priority selector */}
                <div>
                  <Label className="text-sm font-semibold">Prioridad para Lavandería / Taller</Label>
                  <div className="flex gap-2 mt-2">
                    {PRIORIDADES.map((p) => (
                      <button
                        key={p.value}
                        type="button"
                        onClick={() => setPrioridad(p.value)}
                        className={cn(
                          "flex-1 py-2 px-3 rounded-md border text-sm font-medium transition-colors",
                          prioridad === p.value
                            ? p.color + " border-current"
                            : "bg-muted/50 text-muted-foreground border-border hover:bg-muted"
                        )}
                      >
                        {p.label}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Date and comments */}
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div>
                    <Label>Fecha real de devolución</Label>
                    <Popover>
                      <PopoverTrigger asChild>
                        <Button
                          variant="outline"
                          className={cn("w-full justify-start text-left font-normal", !fechaDevolucion && "text-muted-foreground")}
                        >
                          <CalendarIcon className="mr-2 h-4 w-4" />
                          {fechaDevolucion ? format(fechaDevolucion, "PPP", { locale: es }) : "Seleccionar fecha"}
                        </Button>
                      </PopoverTrigger>
                      <PopoverContent className="w-auto p-0" align="start">
                        <Calendar
                          mode="single"
                          selected={fechaDevolucion}
                          onSelect={(d) => d && setFechaDevolucion(d)}
                          initialFocus
                          className={cn("p-3 pointer-events-auto")}
                        />
                      </PopoverContent>
                    </Popover>
                  </div>
                  <div>
                    <Label>Comentarios operativos</Label>
                    <Textarea
                      placeholder="Ej: Sin daños aparentes, limpio."
                      value={comentarios}
                      onChange={(e) => setComentarios(e.target.value)}
                      rows={3}
                    />
                    {!selectedAlquiler.__sinContrato && (
                      <div className="mt-3 space-y-2">
                        <label className="flex items-center gap-2 text-sm font-medium">
                          <input type="checkbox" checked={tieneIncidencia} onChange={(e) => setTieneIncidencia(e.target.checked)} />
                          Registrar observación de inspección
                        </label>
                        {tieneIncidencia && (
                          <Textarea placeholder="Describa la incidencia; requiere revisión humana." value={observacionIncidencia}
                            onChange={(e) => setObservacionIncidencia(e.target.value)} rows={2} />
                        )}
                      </div>
                    )}
                  </div>
                </div>

                <Button
                  className="w-full"
                  size="lg"
                  onClick={handleRegistrarIngreso}
                  disabled={devolucion.isPending || ingresoSinContrato.isPending}
                >
                  <PackageCheck className="h-4 w-4 mr-2" />
                  {devolucion.isPending || ingresoSinContrato.isPending
                    ? "Registrando..."
                    : selectedAlquiler.__sinContrato
                      ? "Confirmar Ingreso sin contrato"
                      : "Confirmar Devolución"}
                </Button>
              </div>
            )}
          </CardContent>
        </Card>
        )}
        {/* History */}
        <div className="space-y-3">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <h2 className="text-lg font-semibold">Historial de Recepciones</h2>
            <div className="flex items-center gap-2">
              {/* Category toggle buttons */}
              <div className="inline-flex rounded-lg border p-0.5 bg-muted/50">
                <button
                  className={cn(
                    "px-3 py-1.5 text-sm font-medium rounded-md transition-colors",
                    categoriaFilter === "vestuario"
                      ? "bg-background text-foreground shadow-sm"
                      : "text-muted-foreground hover:text-foreground"
                  )}
                  onClick={() => { setCategoriaFilter("vestuario"); setPage(0); }}
                >
                  Vestuario
                </button>
                <button
                  className={cn(
                    "px-3 py-1.5 text-sm font-medium rounded-md transition-colors",
                    categoriaFilter === "muñeco"
                      ? "bg-background text-foreground shadow-sm"
                      : "text-muted-foreground hover:text-foreground"
                  )}
                  onClick={() => { setCategoriaFilter("muñeco"); setPage(0); }}
                >
                  Muñeco
                </button>
              </div>

              {/* Status filter */}
              <Select value={estadoFilter || "activo"} onValueChange={(v) => { setEstadoFilter(v as AlquilerEstado); setPage(0); }}>
                <SelectTrigger className="w-56"><SelectValue /></SelectTrigger>
                <SelectContent>
                  {ALQUILER_ESTADOS.map((e) => (
                    <SelectItem key={e.value} value={e.value}>{e.label}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <BotonDescargar
                titulo="Recepción de devoluciones"
                nombreArchivo="recepcion"
                columnas={COLUMNAS_RECEPCION}
                filtros={`Estado: ${ALQUILER_ESTADOS.find((e) => e.value === estadoActual)?.label ?? estadoActual} · ${categoriaFilter === "vestuario" ? "Vestuario" : "Muñecos"}`}
                obtenerFilas={() => traerTodo((p, ps) => fetchAlquileres({ page: p, pageSize: ps, ...paramsHistorial }))}
              />
            </div>
          </div>

          <div className="border rounded-lg">
            <Table>
              <TableHeader>
                <TableRow>
                  {esPendienteRecepcion ? (
                    <>
                      <EncabezadoOrden campo="fecha_recoge" label="Fecha de salida" />
                      <EncabezadoOrden campo="fecha_devuelve" label="Devolución esperada" />
                    </>
                  ) : (
                    <EncabezadoOrden campo="fecha_devolucion_real" label="Fecha de devolución" />
                  )}
                  <TableHead>Disfraz</TableHead>
                  <TableHead>Cliente</TableHead>
                  <TableHead>Estado</TableHead>
                  <TableHead>Comentarios</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {isLoading ? (
                  <TableRow><TableCell colSpan={esPendienteRecepcion ? 6 : 5} className="text-center py-8 text-muted-foreground">Cargando...</TableCell></TableRow>
                ) : historial?.data.length === 0 ? (
                  <TableRow><TableCell colSpan={esPendienteRecepcion ? 6 : 5} className="text-center py-8 text-muted-foreground">Sin recepciones registradas</TableCell></TableRow>
                ) : (
                  historial?.data.map((a) => (
                    <TableRow key={a.id}>
                      {esPendienteRecepcion ? (
                        <>
                          <TableCell className="text-sm whitespace-nowrap">{fmtFechaCalendario(salidaPactada(a))}</TableCell>
                          <TableCell className="text-sm font-medium whitespace-nowrap">{fmtFechaCalendario(devEsperada(a))}</TableCell>
                        </>
                      ) : (
                        <TableCell className="text-sm whitespace-nowrap">
                          {a.fecha_devolucion_real
                            ? format(new Date(a.fecha_devolucion_real), "dd/MM/yy HH:mm", { locale: es })
                            : "—"}
                        </TableCell>
                      )}
                      <TableCell>
                        <p className="font-medium text-sm">{a.disfraces?.nombre}</p>
                        <p className="text-xs text-muted-foreground">{a.disfraces?.sku}</p>
                      </TableCell>
                       <TableCell className="text-sm">{a.contratos?.cliente_nombre_snapshot}</TableCell>
                      <TableCell>
                        <Badge variant="outline" className={ESTADO_COLORS[a.estado] || ""}>{ALQUILER_ESTADOS.find((e) => e.value === a.estado)?.label}</Badge>
                      </TableCell>
                      <TableCell className="text-sm max-w-[200px] truncate">{a.notas || "—"}</TableCell>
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
      </div>
    </AppLayout>
  );
}
