import { useState } from "react";
import AppLayout from "@/components/layout/AppLayout";
import { useTrazabilidad, useResumenDisfraz, useBuscarDisfrazPorSku } from "@/hooks/useTrazabilidad";
import { extractDisfrazIdFromScan } from "@/hooks/useScannerInput";
import CameraScanButton from "@/components/scanner/CameraScanButton";
import { supabase } from "@/integrations/supabase/client";
import { toast } from "sonner";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import { QrCode, Truck, RotateCcw, Sparkles, Wrench, Package, User, Bot, DollarSign } from "lucide-react";
import { format } from "date-fns";
import { es } from "date-fns/locale";

const MODULE_ICON: Record<string, typeof Truck> = {
  movimiento: Truck,
  alquiler: RotateCcw,
  lavanderia: Sparkles,
  taller: Wrench,
};

const MODULE_BORDER_COLOR: Record<string, string> = {
  movimiento: "border-l-blue-500",
  alquiler: "border-l-orange-500",
  lavanderia: "border-l-green-500",
  taller: "border-l-red-500",
};

const MODULE_ICON_COLOR: Record<string, string> = {
  movimiento: "text-blue-500",
  alquiler: "text-orange-500",
  lavanderia: "text-green-500",
  taller: "text-red-500",
};

const MODULE_DOT_COLOR: Record<string, string> = {
  movimiento: "bg-blue-500",
  alquiler: "bg-orange-500",
  lavanderia: "bg-green-500",
  taller: "bg-red-500",
};

const MODULE_LABEL: Record<string, string> = {
  movimiento: "Movimiento",
  alquiler: "Alquiler",
  lavanderia: "Lavandería",
  taller: "Taller",
};

const ESTADO_BADGE_COLOR: Record<string, string> = {
  disponible: "bg-green-100 text-green-800 border-green-300",
  alquilado: "bg-yellow-100 text-yellow-800 border-yellow-300",
  reservado: "bg-blue-100 text-blue-800 border-blue-300",
  devuelto: "bg-gray-100 text-gray-800 border-gray-300",
  observado: "bg-orange-100 text-orange-800 border-orange-300",
  perdido: "bg-red-100 text-red-800 border-red-300",
  vencido: "bg-red-100 text-red-800 border-red-300",
};

export default function Trazabilidad() {
  const [search, setSearch] = useState("");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [selectedLabel, setSelectedLabel] = useState("");

  const { data: results } = useBuscarDisfrazPorSku(search);
  const { data: timeline, isLoading } = useTrazabilidad(selectedId);
  const { data: resumen } = useResumenDisfraz(selectedId);

  const resolverDisfrazPorId = async (id: string) => {
    const { data: disfraz } = await supabase
      .from("disfraces")
      .select("id, sku, nombre")
      .eq("id", id)
      .maybeSingle();
    if (disfraz) {
      setSelectedId(disfraz.id);
      setSelectedLabel(`${disfraz.sku} — ${disfraz.nombre}`);
      setSearch(disfraz.sku);
    } else {
      toast.error("Disfraz no encontrado.");
      setSearch("");
    }
  };


  return (
    <AppLayout>
      <div className="space-y-6">
        <div className="flex items-center gap-3">
          <QrCode className="h-6 w-6 text-primary" />
          <h1 className="text-2xl font-bold">Trazabilidad QR</h1>
        </div>

        {/* Search */}
        <div className="max-w-md">
          <div className="flex items-center gap-2">
            <Input
              placeholder="Escanee QR o ingrese SKU (ej: DJ-000001)..."
              value={search}
              autoFocus
              onChange={(e) => {
                setSearch(e.target.value);
                setSelectedId(null);
              }}
              onKeyDown={async (e) => {
                if (e.key !== "Enter" && e.key !== "Tab") return;
                e.preventDefault();
                const raw = (e.target as HTMLInputElement).value;
                const scannedId = extractDisfrazIdFromScan(raw);
                if (scannedId) {
                  await resolverDisfrazPorId(scannedId);
                } else if (results && results.length === 1) {
                  setSelectedId(results[0].id);
                  setSelectedLabel(`${results[0].sku} — ${results[0].nombre}`);
                  setSearch(results[0].sku);
                }
              }}
            />
            <CameraScanButton
              onScan={async (raw) => {
                const id = extractDisfrazIdFromScan(raw);
                if (!id) { toast.error("QR no reconocido"); return; }
                await resolverDisfrazPorId(id);
              }}
            />
          </div>
          {results && results.length > 0 && !selectedId && (
            <div className="border rounded-md mt-1 max-h-40 overflow-y-auto bg-card">
              {results.map((d) => (
                <button
                  key={d.id}
                  className="w-full text-left px-3 py-2 hover:bg-muted text-sm"
                  onClick={() => { setSelectedId(d.id); setSelectedLabel(`${d.sku} — ${d.nombre}`); setSearch(d.sku); }}
                >
                  <span className="font-medium">{d.sku}</span> — {d.nombre}
                  <Badge variant="outline" className="ml-2 text-xs">{d.estado_alquiler}</Badge>
                </button>
              ))}
            </div>
          )}
        </div>

        {selectedId && (
          <div className="space-y-6">
            <h2 className="text-lg font-semibold">Historial: {selectedLabel}</h2>

            {/* Summary cards */}
            {resumen && (
              <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
                <Card>
                  <CardContent className="p-4 flex flex-col items-center gap-1">
                    <Package className="h-5 w-5 text-muted-foreground" />
                    <span className="text-xs text-muted-foreground">Estado actual</span>
                    <Badge variant="outline" className={`text-xs ${ESTADO_BADGE_COLOR[resumen.estadoActual] || ""}`}>
                      {resumen.estadoActual.replace(/_/g, " ")}
                    </Badge>
                  </CardContent>
                </Card>
                <Card>
                  <CardContent className="p-4 flex flex-col items-center gap-1">
                    <RotateCcw className="h-5 w-5 text-orange-500" />
                    <span className="text-xs text-muted-foreground">Alquileres</span>
                    <span className="text-xl font-bold">{resumen.totalAlquileres}</span>
                  </CardContent>
                </Card>
                <Card>
                  <CardContent className="p-4 flex flex-col items-center gap-1">
                    <Wrench className="h-5 w-5 text-red-500" />
                    <span className="text-xs text-muted-foreground">Reparaciones</span>
                    <span className="text-xl font-bold">{resumen.totalReparaciones}</span>
                  </CardContent>
                </Card>
                <Card>
                  <CardContent className="p-4 flex flex-col items-center gap-1">
                    <Sparkles className="h-5 w-5 text-green-500" />
                    <span className="text-xs text-muted-foreground">Último mantenimiento</span>
                    <span className="text-sm font-medium">
                      {resumen.ultimoMantenimiento
                        ? format(new Date(resumen.ultimoMantenimiento), "dd/MM/yyyy", { locale: es })
                        : "—"}
                    </span>
                  </CardContent>
                </Card>
              </div>
            )}

            {/* Timeline */}
            {isLoading ? (
              <p className="text-muted-foreground">Cargando historial...</p>
            ) : timeline && timeline.length === 0 ? (
              <p className="text-muted-foreground">Sin registros para este disfraz.</p>
            ) : (
              <div className="relative ml-4">
                {/* Vertical line */}
                <div className="absolute left-[15px] top-2 bottom-2 w-0.5 bg-border" />

                <div className="space-y-1">
                  {timeline?.map((event) => {
                    const Icon = MODULE_ICON[event.modulo] || Package;
                    const borderColor = MODULE_BORDER_COLOR[event.modulo] || "border-l-gray-400";
                    const iconColor = MODULE_ICON_COLOR[event.modulo] || "text-gray-400";
                    const dotColor = MODULE_DOT_COLOR[event.modulo] || "bg-gray-400";

                    return (
                      <div key={`${event.modulo}-${event.id}`} className="relative flex items-start gap-4 pl-8 py-3">
                        {/* Dot on the line */}
                        <div className={`absolute left-[11px] top-[18px] h-2.5 w-2.5 rounded-full ${dotColor} ring-2 ring-background z-10`} />

                        {/* Card */}
                        <div className={`flex-1 border-l-4 ${borderColor} rounded-md bg-card p-3 shadow-sm`}>
                          <div className="flex items-start justify-between gap-2">
                            <div className="flex items-center gap-2">
                              <Icon className={`h-4 w-4 flex-shrink-0 ${iconColor}`} />
                              <span className="text-sm font-semibold">{event.descripcion}</span>
                            </div>
                            <div className="flex items-center gap-1.5 flex-shrink-0">
                              {event.esAutomatico && (
                                <Badge variant="secondary" className="text-[10px] h-5 gap-1">
                                  <Bot className="h-3 w-3" />
                                  Sistema
                                </Badge>
                              )}
                              <Badge variant="outline" className="text-[10px] h-5">
                                {MODULE_LABEL[event.modulo] || event.modulo}
                              </Badge>
                            </div>
                          </div>

                          {event.detalle && (
                            <p className="text-xs text-muted-foreground mt-1.5 pl-6">{event.detalle}</p>
                          )}

                          <div className="flex items-center gap-3 mt-2 pl-6 text-xs text-muted-foreground/70">
                            <span>{format(new Date(event.fecha), "dd/MM/yyyy HH:mm", { locale: es })}</span>
                            {event.usuario && (
                              <span className="flex items-center gap-1">
                                <User className="h-3 w-3" />
                                {event.usuario}
                              </span>
                            )}
                            {event.costo != null && event.costo > 0 && (
                              <span className="flex items-center gap-1 text-red-600 font-medium">
                                <DollarSign className="h-3 w-3" />
                                S/ {event.costo.toFixed(2)}
                              </span>
                            )}
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </AppLayout>
  );
}
