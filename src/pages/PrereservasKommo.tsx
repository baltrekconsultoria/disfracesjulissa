import { useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import AppLayout from "@/components/layout/AppLayout";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { ArrowLeft, Inbox, RefreshCw, Search } from "lucide-react";

import KommoEventosTable from "@/components/alquileres/KommoEventosTable";
import PrereservaDetailDialog from "@/components/alquileres/PrereservaDetailDialog";
import { useKommoPrereservas } from "@/hooks/useKommoPrereservas";
import { useDebounce } from "@/hooks/useDebounce";
import { useAuth } from "@/hooks/useAuth";
import {
  ETIQUETA_POR_RESOLVER, PRERESERVA_ESTADOS, disfrazPorResolver, docOculto,
  faltantesPrereserva, filtrarPrereservas, labelEstado,
  type Prereserva, type PrereservaEstado,
} from "@/lib/prereservas";
import { fmtFechaCalendario } from "@/lib/fechas";

const ESTADO_COLORS: Record<string, string> = {
  pendiente: "bg-info/10 text-info border-info/20",
  requiere_revision: "bg-warning/10 text-warning border-warning/20",
  completa: "bg-success/10 text-success border-success/20",
  error: "bg-destructive/10 text-destructive border-destructive/20",
  convertida: "bg-muted text-muted-foreground border-border",
};

export default function PrereservasKommo() {
  const navigate = useNavigate();
  const { isAdmin } = useAuth();
  const [estado, setEstado] = useState<PrereservaEstado | "">("");
  const [search, setSearch] = useState("");
  const debounced = useDebounce(search, 300);
  const [detalle, setDetalle] = useState<Prereserva | null>(null);

  const { data = [], isLoading, isFetching, refetch } = useKommoPrereservas();
  const rows = useMemo(
    () => filtrarPrereservas(data, { estado, search: debounced }),
    [data, estado, debounced],
  );

  // Mantiene abierto el detalle con datos frescos tras invalidar la query.
  const detalleActual = detalle ? data.find((d) => d.id === detalle.id) ?? detalle : null;

  return (
    <AppLayout>
      <div className="p-6 space-y-6">
        <div className="flex items-center justify-between flex-wrap gap-3">
          <div>
            <h1 className="text-2xl font-display font-bold flex items-center gap-2">
              <Inbox className="h-6 w-6 text-primary" /> Prereservas Kommo
            </h1>
            <p className="text-sm text-muted-foreground">
              Bandeja de revisión previa a la conversión en alquiler.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <Button variant="outline" onClick={() => navigate("/alquileres")}>
              <ArrowLeft className="h-4 w-4 mr-2" /> Alquileres
            </Button>
            <Button variant="outline" onClick={() => void refetch()} disabled={isFetching}>
              <RefreshCw className={`h-4 w-4 mr-2 ${isFetching ? "animate-spin" : ""}`} /> Actualizar
            </Button>
          </div>
        </div>

        <Tabs defaultValue="prereservas">
          <TabsList>
            <TabsTrigger value="prereservas">Prereservas</TabsTrigger>
            {isAdmin && <TabsTrigger value="eventos">Eventos Kommo</TabsTrigger>}
          </TabsList>

          <TabsContent value="prereservas" className="space-y-4 pt-4">
            <Card>
              <CardHeader className="pb-3"><CardTitle className="text-base">Filtros</CardTitle></CardHeader>
              <CardContent className="flex gap-3 flex-wrap">
                <div className="relative flex-1 min-w-[240px]">
                  <Search className="absolute left-2 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                  <Input
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    placeholder="Cliente, documento, teléfono, SKU o lead…"
                    className="pl-8"
                    aria-label="Buscar prereservas"
                  />
                </div>
                <Select value={estado || "all"} onValueChange={(v) => setEstado(v === "all" ? "" : (v as PrereservaEstado))}>
                  <SelectTrigger className="w-[200px]" aria-label="Filtrar por estado"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">Todas</SelectItem>
                    {PRERESERVA_ESTADOS.map((e) => (
                      <SelectItem key={e.value} value={e.value}>{e.label}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </CardContent>
            </Card>

            <Card>
              <CardContent className="p-0 overflow-x-auto">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Recibida</TableHead>
                      <TableHead>Lead</TableHead>
                      <TableHead>Cliente</TableHead>
                      <TableHead>Documento</TableHead>
                      <TableHead>Disfraz</TableHead>
                      <TableHead>Recoge</TableHead>
                      <TableHead>Devuelve</TableHead>
                      <TableHead>Canal</TableHead>
                      <TableHead>Estado</TableHead>
                      <TableHead className="text-right">Faltantes</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {isLoading && (
                      <TableRow><TableCell colSpan={10} className="py-8 text-center text-muted-foreground">Cargando…</TableCell></TableRow>
                    )}
                    {!isLoading && rows.length === 0 && (
                      <TableRow>
                        <TableCell colSpan={10} className="py-12 text-center text-muted-foreground">
                          <p className="font-medium">
                            {data.length === 0
                              ? "No hay prereservas recibidas todavía."
                              : "Ninguna prereserva coincide con los filtros."}
                          </p>
                          {data.length === 0 && (
                            <p className="text-xs mt-1">
                              Las prereservas provenientes de Kommo aparecerán aquí para revisión antes de
                              convertirse en alquiler.
                            </p>
                          )}
                        </TableCell>
                      </TableRow>
                    )}
                    {rows.map((p) => {
                      const faltantes = faltantesPrereserva(p);
                      return (
                        <TableRow
                          key={p.id}
                          className="cursor-pointer"
                          onClick={() => setDetalle(p)}
                        >
                          <TableCell className="text-xs">{fmtFechaCalendario(p.created_at)}</TableCell>
                          <TableCell className="font-mono text-xs">{p.kommo_lead_id}</TableCell>
                          <TableCell className="text-sm">{p.nombre || "—"}</TableCell>
                          <TableCell className="font-mono text-xs">{docOculto(p.dni)}</TableCell>
                          <TableCell className="text-xs">
                            {disfrazPorResolver(p) ? (
                              <span className="text-warning">
                                {ETIQUETA_POR_RESOLVER}
                                {p.texto_disfraz_solicitado ? ` · ${p.texto_disfraz_solicitado}` : ""}
                              </span>
                            ) : (
                              <span className="font-mono">{p.sku_texto}</span>
                            )}
                          </TableCell>
                          <TableCell className="text-xs">{fmtFechaCalendario(p.fecha_recoge)}</TableCell>
                          <TableCell className="text-xs">{fmtFechaCalendario(p.fecha_devuelve)}</TableCell>
                          <TableCell className="text-xs">{p.canal_origen ?? "—"}</TableCell>
                          <TableCell>
                            <Badge variant="outline" className={ESTADO_COLORS[p.estado]}>
                              {labelEstado(p.estado)}
                            </Badge>
                          </TableCell>
                          <TableCell className="text-right text-xs">{faltantes.length}</TableCell>
                        </TableRow>
                      );
                    })}
                  </TableBody>
                </Table>
              </CardContent>
            </Card>
          </TabsContent>

          {isAdmin && (
            <TabsContent value="eventos" className="pt-4">
              <KommoEventosTable />
            </TabsContent>
          )}
        </Tabs>
      </div>

      <PrereservaDetailDialog
        prereserva={detalleActual}
        open={!!detalleActual}
        onClose={() => setDetalle(null)}
      />
    </AppLayout>
  );
}
