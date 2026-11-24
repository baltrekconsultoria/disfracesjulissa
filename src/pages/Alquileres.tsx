import { useState, useEffect, useMemo } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { parseLeadIdParam } from "@/lib/kommoLead";

import AppLayout from "@/components/layout/AppLayout";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { AlertTriangle, ChevronDown, Eye, FileSignature, FileText, Inbox, Plus, Search, Truck, X, Package } from "lucide-react";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { useAlquileres, ALQUILER_ESTADOS, type AlquilerEstado, type Alquiler } from "@/hooks/useAlquileres";
import AlquilerWizard from "@/components/alquileres/AlquilerWizard";
import AlquilerDetailDialog from "@/components/alquileres/AlquilerDetailDialog";
import EntregaRecibiDialog from "@/components/alquileres/EntregaRecibiDialog";
import KommoPendientesPanel from "@/components/alquileres/KommoPendientesPanel";
import { useKommoIncidencias } from "@/hooks/useKommoEnvios";
import { resumir } from "@/lib/kommoClasificacion";
import { BotonDescargar } from "@/components/common/BotonDescargar";
import { traerTodo } from "@/lib/exportar";
import { COLUMNAS_ALQUILERES } from "@/lib/exportColumnas";
import { fetchAlquileres } from "@/hooks/useAlquileres";
import FiltroFechasAlquiler, { FILTRO_FECHA_VACIO, type FiltroFecha } from "@/components/alquileres/FiltroFechasAlquiler";

import { extractDisfrazIdFromScan } from "@/hooks/useScannerInput";
import CameraScanButton from "@/components/scanner/CameraScanButton";
import { supabase } from "@/integrations/supabase/client";
import { toast } from "sonner";
import { useAlquilerDraftSummary, clearAlquilerDraft } from "@/hooks/useAlquilerDraft";
import { useAuth } from "@/hooks/useAuth";
import { useDebounce } from "@/hooks/useDebounce";

import { muestraPendienteRecibi, contarElegiblesRecibi, esElegibleRecibi } from "@/lib/recibi";
import { esAlquilerLegado } from "@/lib/legado";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import { fmtFechaCalendario } from "@/lib/fechas";


import { formatDistanceToNow } from "date-fns";
import { es } from "date-fns/locale";




const ESTADO_COLORS: Record<string, string> = {
  reservado: "bg-info/10 text-info border-info/20",
  activo: "bg-warning/10 text-warning border-warning/20",
  devuelto: "bg-success/10 text-success border-success/20",
  observado: "bg-[hsl(30,80%,50%)]/10 text-[hsl(30,80%,50%)] border-[hsl(30,80%,50%)]/20",
  vencido: "bg-destructive/10 text-destructive border-destructive/20",
  perdido: "bg-destructive/10 text-destructive border-destructive/20",
  anulado: "bg-muted text-muted-foreground border-border",
};

export default function Alquileres() {
  const [page, setPage] = useState(0);
  const [estado, setEstado] = useState<AlquilerEstado | "">("");
  const [search, setSearch] = useState("");
  const { data: kommoData } = useKommoIncidencias();
  const kommoRevision = useMemo(() => resumir(kommoData?.envios ?? []).contratosRevision, [kommoData]);
  const [wizardOpen, setWizardOpen] = useState(false);
  const [detailId, setDetailId] = useState<string | null>(null);
  const [finalizarAlquiler, setFinalizarAlquiler] = useState<Alquiler | null>(null);
  const [entregarAlquiler, setEntregarAlquiler] = useState<Alquiler | null>(null);
  const { profile } = useAuth();
  const qc = useQueryClient();
  const [searchParams, setSearchParams] = useSearchParams();
  const navigate = useNavigate();

  // ?lead_id=<entero positivo>: vincula el contrato a un lead YA EXISTENTE de Kommo.
  const rawLeadId = searchParams.get("lead_id");
  const leadParse = useMemo(() => parseLeadIdParam(rawLeadId), [rawLeadId]);
  const leadIdFromUrl = leadParse.ok ? leadParse.leadId : null;

  useEffect(() => {
    if (rawLeadId !== null && !leadParse.ok && leadParse.reason === "invalid") {
      toast.warning("El parámetro lead_id no es un número válido: se ignoró el vínculo con Kommo.");
    }
  }, [rawLeadId, leadParse]);

  // ?nuevo=1&disfraz=<uuid>: viene del alta rápida "Guardar y alquilar".
  const disfrazFromUrl = searchParams.get("disfraz");
  useEffect(() => {
    if (searchParams.get("nuevo") === "1" && disfrazFromUrl) setWizardOpen(true);
  }, [disfrazFromUrl]);
  const limpiarDisfrazParam = () => {
    if (!searchParams.has("disfraz") && !searchParams.has("nuevo")) return;
    const next = new URLSearchParams(searchParams);
    next.delete("disfraz"); next.delete("nuevo");
    setSearchParams(next, { replace: true });
  };

  /** Limpia ?lead_id= tras crear el contrato para que no se reutilice en otro. */
  const limpiarLeadParam = () => {
    if (!searchParams.has("lead_id")) return;
    const next = new URLSearchParams(searchParams);
    next.delete("lead_id");
    setSearchParams(next, { replace: true });
  };


  const userId = (profile as any)?.id ?? null;
  const { resumen, savedAt, conflict } = useAlquilerDraftSummary(userId);
  const hasDraft = !!resumen?.disfraz_id || !!resumen?.cliente_id || !!savedAt;

  const procesarScanAlquileres = async (id: string) => {
    const { data, error } = await supabase
      .from("disfraces")
      .select("sku, nombre")
      .eq("id", id)
      .maybeSingle();
    if (error || !data) {
      toast.error("Disfraz no encontrado");
      return;
    }
    setSearch(data.sku);
    setPage(0);
    toast.success(`Filtrando por ${data.sku}`);
  };




  const debouncedSearch = useDebounce(search, 300);
  useEffect(() => { setPage(0); }, [debouncedSearch]);
  const [filtroFecha, setFiltroFecha] = useState<FiltroFecha>(FILTRO_FECHA_VACIO);
  const { data, isLoading } = useAlquileres({
    page, pageSize: 25, estado, search: debouncedSearch,
    fechaTipo: filtroFecha.tipo, fechaDesde: filtroFecha.desde, fechaHasta: filtroFecha.hasta,
  });
  const rows = data?.data ?? [];


  // Auto-discard draft when a contract for the same disfraz already exists (by current user)
  useEffect(() => {
    if (!resumen?.disfraz_id || !userId) return;
    const mine = (data?.data ?? []).find(
      (a) => a.disfraz_id === resumen.disfraz_id && a.user_id === userId && ["activo", "reservado"].includes(a.estado)
    );
    if (mine) {
      clearAlquilerDraft(userId);
      toast.info(`Borrador descartado: ya generaste el contrato N° ${mine.numero_contrato}.`);
    }
  }, [data, resumen?.disfraz_id, userId]);

  /**
   * Abre el diálogo RECIBÍ sólo si el contrato tiene disfraces realmente entregables.
   * Evita mostrar el formulario en contratos ya cerrados (p. ej. devueltos) cuyo
   * pendiente quedó visible por datos obsoletos en la tabla.
   */
  const abrirEntregaRecibi = async (a: Alquiler) => {
    const { data: hermanos, error } = await supabase
      .from("alquileres")
      .select("id, estado, firma_recibi, requiere_traslado, traslados!traslados_alquiler_id_fkey(estado)")
      .eq("numero_contrato", a.numero_contrato);
    if (error) {
      toast.error("No se pudo verificar el contrato. Intenta nuevamente.");
      return;
    }
    const rows = (hermanos ?? []) as any[];
    // El override de traslado se resuelve dentro del diálogo; aquí basta con que exista
    // al menos un disfraz entregable, aun si su traslado sigue pendiente.
    if (contarElegiblesRecibi(rows, true) === 0) {
      toast.error(
        "Este contrato ya no admite la firma RECIBÍ: los disfraces ya fueron entregados o el contrato está cerrado. Genera un contrato nuevo si el cliente volverá a llevárselos."
      );
      qc.invalidateQueries({ queryKey: ["alquileres"] });
      qc.invalidateQueries({ queryKey: ["alquiler", a.id] });
      return;
    }
    setEntregarAlquiler(a);
  };

  /**
   * Continuidad tras firmar ACEPTADO en el wizard cuando el cliente se lleva el disfraz ahora:
   * lee el contrato recién creado desde el servidor (sin depender del refresco del listado)
   * y abre el flujo EXISTENTE de Entrega/Firma RECIBÍ.
   */
  const abrirEntregaTrasCrear = async (numeroContrato: string) => {
    qc.invalidateQueries({ queryKey: ["alquileres"] });
    qc.invalidateQueries({ queryKey: ["pendientes-recibi"] });
    // La ventana de entrega debe abrirse sí o sí: se espera al cierre del asistente
    // y se reintenta la lectura antes de rendirse.
    const leer = async () =>
      await supabase
        .from("alquileres")
        .select("*, disfraces(sku, nombre), contratos(cliente_nombre_snapshot, cliente_dni_snapshot, cliente_telefono_snapshot, cliente_direccion_snapshot, cliente_acepta_datos_snapshot, cliente_acepta_datos_at_snapshot, snapshot_origen, snapshot_confianza, sellado_at), traslados!traslados_alquiler_id_fkey(estado)")
        .eq("numero_contrato", numeroContrato)
        .order("created_at", { ascending: true });

    await new Promise((r) => setTimeout(r, 150));
    let { data: filas, error } = await leer();
    if (error || !filas?.length) {
      await new Promise((r) => setTimeout(r, 600));
      ({ data: filas, error } = await leer());
    }
    if (error || !filas?.length) {
      toast.error(
        `Contrato N° ${numeroContrato} creado, pero no se pudo abrir la entrega. Reintenta desde el aviso o el botón «Entregar».`,
        {
          duration: 15000,
          action: { label: "Reintentar", onClick: () => void abrirEntregaTrasCrear(numeroContrato) },
        }
      );
      return;
    }
    // Normaliza el embed a la forma `traslado` que ya consume EntregaRecibiDialog,
    // para evaluar el traslado pendiente con el dato real (sin falsos positivos).
    const rows = (filas as any[]).map((r) => ({
      ...r,
      traslado: Array.isArray(r.traslados) ? r.traslados[0] ?? null : r.traslados ?? null,
    }));
    const base = rows.find((r) => esElegibleRecibi(r, true)) ?? rows[0];
    await abrirEntregaRecibi(base as Alquiler);

  };

  /**
   * Entregas del día sin firma RECIBÍ: aviso insistente hasta completarlas.
   * Se consideran los contratos ya generados cuya fecha de recojo es hoy o anterior.
   */
  // Inicia contraído en todos los dispositivos; solo el usuario lo abre.
  const [recibiAbierto, setRecibiAbierto] = useState(false);

  const { data: pendientesRecibi = [] } = useQuery({
    queryKey: ["pendientes-recibi"],
    refetchInterval: 60000,
    queryFn: async () => {
      const finDeHoy = new Date();
      finDeHoy.setHours(23, 59, 59, 999);
      const { data, error } = await supabase
        .from("alquileres")
        .select("*, disfraces(sku, nombre), contratos(cliente_nombre_snapshot), traslados!traslados_alquiler_id_fkey(estado)")
        .not("contrato_generado_at", "is", null)
        .is("firma_recibi", null)
        .in("estado", ["activo", "reservado"])
        .lte("fecha_recoge", finDeHoy.toISOString())
        .order("created_at", { ascending: false })
        .limit(50);
      if (error) throw error;
      const vistos = new Set<string>();
      return (data ?? []).filter((r: any) => {
        if (!esElegibleRecibi({ ...r, traslado: Array.isArray(r.traslados) ? r.traslados[0] ?? null : r.traslados }, true)) return false;
        if (vistos.has(r.numero_contrato)) return false;
        vistos.add(r.numero_contrato);
        return true;
      }) as any[];
    },
  });

  return (
    <AppLayout>
      <div className="p-6 space-y-6">
        <div className="flex items-center justify-between flex-wrap gap-3">
          <div>
            <h1 className="text-2xl font-display font-bold flex items-center gap-2">
              <FileText className="h-6 w-6 text-primary" /> Alquileres y Contratos
            </h1>
            <p className="text-sm text-muted-foreground">Gestión de contratos y reservas.</p>
          </div>
          <div className="flex items-center gap-2 flex-wrap">
            {hasDraft && (
              <Popover>
                <PopoverTrigger asChild>
                  <button
                    type="button"
                    className="flex items-center gap-2 rounded-md border border-warning/40 bg-warning/10 px-2.5 py-1.5 text-xs text-warning hover:bg-warning/20 transition-colors max-w-[280px]"
                    title="Borrador en curso"
                  >
                    <Package className="h-3.5 w-3.5 shrink-0" />
                    <span className="flex flex-col items-start min-w-0">
                      <span className="font-mono font-semibold truncate w-full">
                        {resumen?.sku ?? "Borrador"}
                      </span>
                      <span className="truncate w-full opacity-80">
                        {resumen?.nombre ?? "Sin disfraz"}
                        {resumen?.talla ? ` · T ${resumen.talla}` : ""}
                      </span>
                    </span>
                  </button>
                </PopoverTrigger>
                <PopoverContent align="end" className="w-80 p-3 space-y-2">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <p className="text-xs uppercase tracking-wide text-muted-foreground">Borrador en curso</p>
                      <p className="text-sm font-semibold">{resumen?.nombre ?? "Sin disfraz seleccionado"}</p>
                      {resumen?.sku && (
                        <p className="text-xs font-mono text-muted-foreground">
                          {resumen.sku}{resumen.talla ? ` · Talla ${resumen.talla}` : ""}
                        </p>
                      )}
                    </div>
                  </div>
                  {resumen?.cliente_nombre && (
                    <p className="text-xs">
                      <span className="text-muted-foreground">Cliente:</span>{" "}
                      <b>{resumen.cliente_nombre}</b>
                    </p>
                  )}
                  {savedAt && (
                    <p className="text-[11px] text-muted-foreground">
                      Guardado {formatDistanceToNow(new Date(savedAt), { addSuffix: true, locale: es })}
                    </p>
                  )}
                  {conflict.ok === false && conflict.reason === "not_available" && (
                    <p className="text-[11px] text-destructive">
                      Disfraz no disponible (estado: {conflict.estado ?? "—"}).
                    </p>
                  )}
                  <div className="flex gap-2 pt-1">
                    <Button size="sm" className="flex-1" onClick={() => setWizardOpen(true)}>
                      Reanudar
                    </Button>
                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={() => {
                        clearAlquilerDraft(userId);
                        toast.success("Borrador descartado");
                      }}
                    >
                      <X className="h-4 w-4" />
                    </Button>
                  </div>
                </PopoverContent>
              </Popover>
            )}
            <Button variant="outline" onClick={() => navigate("/alquileres/prereservas")}>
              <Inbox className="h-4 w-4 mr-2" /> Prereservas Kommo
            </Button>
            <Button onClick={() => setWizardOpen(true)}>
              <Plus className="h-4 w-4 mr-2" /> Nuevo contrato
            </Button>
          </div>
        </div>

        {pendientesRecibi.length > 0 && (
          <Collapsible
            open={recibiAbierto}
            onOpenChange={setRecibiAbierto}
            className="rounded-md border border-destructive/40 bg-destructive/10"
          >
            <CollapsibleTrigger className="flex w-full min-w-0 items-center gap-2 p-3 text-left text-sm font-semibold text-destructive">
              <AlertTriangle className="h-4 w-4 shrink-0" />
              <span className="min-w-0 flex-1 break-words">Entregas sin firma RECIBÍ</span>
              <Badge variant="destructive" className="shrink-0 text-xs">{pendientesRecibi.length}</Badge>
              <ChevronDown className={`h-4 w-4 shrink-0 transition-transform ${recibiAbierto ? "" : "-rotate-90"}`} />
            </CollapsibleTrigger>
            <CollapsibleContent className="space-y-2 px-3 pb-3">
              <p className="text-xs text-destructive/90">
                El disfraz se lleva hoy pero falta la firma de entrega. Complétala para cerrar el contrato.
              </p>
              <div className="flex flex-wrap gap-2">
                {pendientesRecibi.map((a: any) => (
                  <Button
                    key={a.id}
                    size="sm"
                    variant="destructive"
                    className="h-auto max-w-full whitespace-normal py-1.5 text-left"
                    onClick={() => void abrirEntregaRecibi(a as Alquiler)}
                  >
                    <FileSignature className="h-3.5 w-3.5 mr-1 shrink-0" />
                    <span className="min-w-0 break-words">
                      N° {a.numero_contrato}
                      {a.contratos?.cliente_nombre_snapshot ? ` · ${a.contratos.cliente_nombre_snapshot}` : ""}
                    </span>
                  </Button>
                ))}
              </div>
            </CollapsibleContent>
          </Collapsible>
        )}

        <KommoPendientesPanel onAbrirContrato={(n) => { setSearch(n); setPage(0); }} />

        <Card>

          <CardHeader className="pb-3">
            <CardTitle className="text-base">Filtros</CardTitle>
          </CardHeader>
          <CardContent className="flex gap-3 flex-wrap">
            <div className="flex items-center gap-2 flex-1 min-w-[240px]">
              <div className="relative flex-1">
                <Search className="absolute left-2 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                <Input
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  onKeyDown={async (e) => {
                    if (e.key !== "Enter" && e.key !== "Tab") return;
                    const raw = (e.target as HTMLInputElement).value;
                    const id = extractDisfrazIdFromScan(raw);
                    if (!id) return;
                    e.preventDefault();
                    await procesarScanAlquileres(id);
                  }}
                  placeholder="N° contrato, SKU, cliente, DNI o escanear QR…"
                  className="pl-8"
                />
              </div>
              <CameraScanButton
                onScan={async (raw) => {
                  const id = extractDisfrazIdFromScan(raw);
                  if (!id) { toast.error("QR no reconocido"); return; }
                  await procesarScanAlquileres(id);
                }}
              />
            </div>
            <Select value={estado || "all"} onValueChange={(v) => { setEstado(v === "all" ? "" : (v as AlquilerEstado)); setPage(0); }}>
              <SelectTrigger className="w-[180px]"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="all">Todos los estados</SelectItem>
                {ALQUILER_ESTADOS.map((e) => (
                  <SelectItem key={e.value} value={e.value}>{e.label}</SelectItem>
                ))}
              </SelectContent>
            </Select>
            <FiltroFechasAlquiler value={filtroFecha} onChange={(v) => { setFiltroFecha(v); setPage(0); }} />
            <div className="ml-auto">
              <BotonDescargar
                titulo="Alquileres"
                nombreArchivo="alquileres"
                columnas={COLUMNAS_ALQUILERES}
                filtros={[
                  debouncedSearch && `Búsqueda: ${debouncedSearch}`,
                  estado && `Estado: ${ALQUILER_ESTADOS.find((e) => e.value === estado)?.label ?? estado}`,
                  filtroFecha.desde && `${filtroFecha.tipo === "cerrados" ? "Cerrados" : "Creados"}: ${filtroFecha.desde}${filtroFecha.hasta && filtroFecha.hasta !== filtroFecha.desde ? ` a ${filtroFecha.hasta}` : ""}`,
                ].filter(Boolean).join(" · ")}
                obtenerFilas={() => traerTodo((p, ps) => fetchAlquileres({
                  page: p, pageSize: ps, estado, search: debouncedSearch,
                  fechaTipo: filtroFecha.tipo, fechaDesde: filtroFecha.desde, fechaHasta: filtroFecha.hasta,
                }))}
              />
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="p-0">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>N° Contrato</TableHead>
                  <TableHead>Cliente</TableHead>
                  <TableHead>Disfraz</TableHead>
                  <TableHead>Recoge</TableHead>
                  <TableHead>Devuelve</TableHead>
                  <TableHead className="text-right">Total</TableHead>
                  <TableHead className="text-right">A cuenta</TableHead>
                  <TableHead className="text-right">Resta</TableHead>
                  <TableHead>Estado</TableHead>
                  <TableHead className="text-right">Acciones</TableHead>

                </TableRow>
              </TableHeader>
              <TableBody>
                {isLoading && (
                  <TableRow><TableCell colSpan={10} className="text-center py-8 text-muted-foreground">Cargando…</TableCell></TableRow>
                )}
                {!isLoading && rows.length === 0 && (
                  <TableRow><TableCell colSpan={10} className="text-center py-8 text-muted-foreground">{debouncedSearch ? `No se encontraron alquileres para «${debouncedSearch}».` : filtroFecha.desde ? "No hay alquileres en este rango." : "Sin alquileres."}</TableCell></TableRow>
                )}


                {rows.map((a) => {
                  const total = Number(a.total ?? 0);
                  const aCuenta = Number(a.a_cuenta ?? 0);
                  const hermanos = rows.filter((r) => r.numero_contrato === a.numero_contrato);
                  const idx = hermanos.findIndex((r) => r.id === a.id) + 1;
                  return (
                    <TableRow key={a.id}>
                      <TableCell className="font-mono font-medium">
                        {a.numero_contrato}
                        {a.numero_contrato && kommoRevision.has(a.numero_contrato) && (
                          <span title="Kommo: requiere revisión" aria-label="Kommo: requiere revisión" className="ml-1.5 inline-block h-2 w-2 rounded-full bg-destructive align-middle" />
                        )}
                        {hermanos.length > 1 && (
                          <Badge variant="outline" className="ml-2 text-[10px] font-sans">
                            {idx} de {hermanos.length}
                          </Badge>
                        )}
                      </TableCell>
                      <TableCell>
                        {a.contratos?.cliente_nombre_snapshot ?? "—"}
                        {esAlquilerLegado(a as any) && (
                          <Badge variant="outline" className="ml-2 text-[10px] bg-muted text-muted-foreground border-border">
                            Histórico
                          </Badge>
                        )}
                      </TableCell>


                      <TableCell>
                        <div className="text-xs">
                          <div className="font-medium">{a.disfraces?.nombre}</div>
                          <div className="text-muted-foreground font-mono">{a.disfraces?.sku}</div>
                        </div>
                      </TableCell>
                      <TableCell className="text-xs">{fmtFechaCalendario(a.fecha_recoge)}</TableCell>
                      <TableCell className="text-xs">{fmtFechaCalendario(a.fecha_devuelve)}</TableCell>
                      <TableCell className="text-right">S/ {total.toFixed(2)}</TableCell>
                      <TableCell className="text-right">S/ {aCuenta.toFixed(2)}</TableCell>
                      <TableCell className="text-right font-medium">S/ {(total - aCuenta).toFixed(2)}</TableCell>
                      <TableCell>
                        <div className="flex flex-col gap-1">
                          {!a.contrato_generado_at ? (
                            <Badge variant="outline" className="bg-info/10 text-info border-info/20">
                              <FileSignature className="h-3 w-3 mr-1" /> Pendiente ACEPTADO
                            </Badge>
                          ) : muestraPendienteRecibi(a as any) ? (
                            <Badge variant="outline" className="bg-warning/10 text-warning border-warning/20">
                              <FileSignature className="h-3 w-3 mr-1" /> Pendiente RECIBÍ
                            </Badge>
                          ) : (
                            <Badge variant="outline" className={ESTADO_COLORS[a.estado]}>{ALQUILER_ESTADOS.find(e => e.value === a.estado)?.label ?? a.estado}</Badge>
                          )}

                          {a.requiere_traslado && (
                            <Badge variant="outline" className="border-warning text-warning text-[10px]">
                              <Truck className="h-3 w-3 mr-1" /> Traslado
                            </Badge>
                          )}
                        </div>
                      </TableCell>

                      <TableCell className="text-right whitespace-nowrap">
                        {muestraPendienteRecibi(a as any) && (
                          <Button size="sm" variant="outline" className="mr-1" onClick={() => void abrirEntregaRecibi(a)}>
                            <FileSignature className="h-4 w-4 mr-1" /> Entregar
                          </Button>
                        )}
                        <Button variant="ghost" size="sm" onClick={() => setDetailId(a.id)}>
                          <Eye className="h-4 w-4 mr-1" /> Ver
                        </Button>
                      </TableCell>
                    </TableRow>
                  );
                })}

              </TableBody>
            </Table>
          </CardContent>
        </Card>

        {(() => {
          const total = data?.count ?? 0;
          const totalPages = Math.max(1, Math.ceil(total / 25));
          const desde = total === 0 ? 0 : page * 25 + 1;
          const hasta = Math.min(total, (page + 1) * 25);
          const nums: (number | "…")[] = [];
          for (let i = 0; i < totalPages; i++) {
            if (i === 0 || i === totalPages - 1 || Math.abs(i - page) <= 1) nums.push(i);
            else if (nums[nums.length - 1] !== "…") nums.push("…");
          }
          return (
            <div className="flex flex-wrap justify-between items-center gap-3 text-sm">
              <div className="text-muted-foreground">
                Mostrando {desde}–{hasta} de {total} contratos ·{" "}
                <span className="font-medium text-foreground">Página {page + 1} de {totalPages}</span>
              </div>
              <div className="flex flex-wrap gap-1">
                <Button variant="outline" size="sm" disabled={page === 0} onClick={() => setPage(0)}>Primera</Button>
                <Button variant="outline" size="sm" disabled={page === 0} onClick={() => setPage(page - 1)}>Anterior</Button>
                {nums.map((n, idx) =>
                  n === "…" ? (
                    <span key={`e${idx}`} className="px-2 py-1 text-muted-foreground">…</span>
                  ) : (
                    <Button key={n} size="sm" variant={n === page ? "default" : "outline"} onClick={() => setPage(n)} aria-current={n === page ? "page" : undefined}>
                      {n + 1}
                    </Button>
                  )
                )}
                <Button variant="outline" size="sm" disabled={page >= totalPages - 1} onClick={() => setPage(page + 1)}>Siguiente</Button>
                <Button variant="outline" size="sm" disabled={page >= totalPages - 1} onClick={() => setPage(totalPages - 1)}>Última</Button>
              </div>
            </div>
          );
        })()}
      </div>

      <AlquilerWizard
        open={wizardOpen}
        onClose={() => { setWizardOpen(false); limpiarDisfrazParam(); }}
        initialKommoLeadId={leadIdFromUrl}
        initialDisfrazId={disfrazFromUrl}
        onContratoCreado={(n) => { limpiarLeadParam(); limpiarDisfrazParam(); }}
        onEntregaInmediata={(numero) => void abrirEntregaTrasCrear(numero)}
      />


      <AlquilerWizard
        open={!!finalizarAlquiler}
        alquiler={finalizarAlquiler}
        onClose={() => setFinalizarAlquiler(null)}
      />
      <AlquilerDetailDialog
        alquilerId={detailId}
        open={!!detailId}
        onClose={() => setDetailId(null)}
        onFinalizar={(a) => { setDetailId(null); setFinalizarAlquiler(a); }}
        onEntregar={(a) => { setDetailId(null); void abrirEntregaRecibi(a); }}

      />
      <EntregaRecibiDialog
        alquiler={entregarAlquiler}
        open={!!entregarAlquiler}
        onClose={() => {
          setEntregarAlquiler(null);
          qc.invalidateQueries({ queryKey: ["pendientes-recibi"] });
        }}
      />


    </AppLayout>
  );
}
