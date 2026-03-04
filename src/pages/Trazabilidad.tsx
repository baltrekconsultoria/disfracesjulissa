import { useState } from "react";
import AppLayout from "@/components/layout/AppLayout";
import { useTrazabilidad, useBuscarDisfrazPorSku } from "@/hooks/useTrazabilidad";
import { extractDisfrazIdFromScan, fetchDisfrazById } from "@/hooks/useScannerInput";
import { toast } from "sonner";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { QrCode, Truck, RotateCcw, Sparkles, Wrench, Clock } from "lucide-react";
import { format } from "date-fns";
import { es } from "date-fns/locale";

const MODULE_ICON: Record<string, typeof Truck> = {
  movimiento: Truck,
  alquiler: RotateCcw,
  lavanderia: Sparkles,
  taller: Wrench,
  auditoria: Clock,
};

const MODULE_COLOR: Record<string, string> = {
  movimiento: "border-l-info",
  alquiler: "border-l-warning",
  lavanderia: "border-l-accent",
  taller: "border-l-destructive",
  auditoria: "border-l-muted-foreground",
};

export default function Trazabilidad() {
  const [search, setSearch] = useState("");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [selectedLabel, setSelectedLabel] = useState("");

  const { data: results } = useBuscarDisfrazPorSku(search);
  const { data: timeline, isLoading } = useTrazabilidad(selectedId);

  return (
    <AppLayout>
      <div className="space-y-6">
        <div className="flex items-center gap-3">
          <QrCode className="h-6 w-6 text-primary" />
          <h1 className="text-2xl font-bold">Trazabilidad QR</h1>
        </div>

        <div className="max-w-md">
          <Input
            placeholder="Escanee QR o ingrese SKU (ej: DJ-000001)..."
            value={search}
            onChange={(e) => { setSearch(e.target.value); setSelectedId(null); }}
            onKeyDown={async (e) => {
              if (e.key !== "Enter") return;
              e.preventDefault();
              const scannedId = extractDisfrazIdFromScan(search);
              if (scannedId) {
                const disfraz = await fetchDisfrazById(scannedId);
                if (disfraz) {
                  setSelectedId(disfraz.id);
                  setSelectedLabel(`${disfraz.sku} — ${disfraz.nombre}`);
                  setSearch(disfraz.sku);
                } else {
                  toast.error("Disfraz no encontrado.");
                  setSearch("");
                }
              } else if (results && results.length === 1) {
                setSelectedId(results[0].id);
                setSelectedLabel(`${results[0].sku} — ${results[0].nombre}`);
                setSearch(results[0].sku);
              }
            }}
          />
          {results && results.length > 0 && !selectedId && (
            <div className="border rounded-md mt-1 max-h-40 overflow-y-auto">
              {results.map((d) => (
                <button
                  key={d.id}
                  className="w-full text-left px-3 py-2 hover:bg-muted text-sm"
                  onClick={() => { setSelectedId(d.id); setSelectedLabel(`${d.sku} — ${d.nombre}`); setSearch(d.sku); }}
                >
                  <span className="font-medium">{d.sku}</span> — {d.nombre}
                  <Badge variant="outline" className="ml-2 text-xs">{d.estado_general}</Badge>
                </button>
              ))}
            </div>
          )}
        </div>

        {selectedId && (
          <div>
            <h2 className="text-lg font-semibold mb-4">Historial: {selectedLabel}</h2>

            {isLoading ? (
              <p className="text-muted-foreground">Cargando historial...</p>
            ) : timeline && timeline.length === 0 ? (
              <p className="text-muted-foreground">Sin registros para este disfraz.</p>
            ) : (
              <div className="relative">
                <div className="absolute left-6 top-0 bottom-0 w-px bg-border" />
                <div className="space-y-4">
                  {timeline?.map((event) => {
                    const Icon = MODULE_ICON[event.modulo] || Clock;
                    return (
                      <div key={`${event.modulo}-${event.id}`} className={`relative flex gap-4 pl-3 border-l-4 ${MODULE_COLOR[event.modulo] || "border-l-border"} ml-4 py-2`}>
                        <div className="flex-shrink-0 mt-0.5">
                          <div className="h-8 w-8 rounded-full bg-muted flex items-center justify-center">
                            <Icon className="h-4 w-4 text-muted-foreground" />
                          </div>
                        </div>
                        <div className="flex-1 min-w-0">
                          <p className="text-sm font-medium">{event.descripcion}</p>
                          {event.detalle && (
                            <p className="text-xs text-muted-foreground mt-0.5">{event.detalle}</p>
                          )}
                          <p className="text-xs text-muted-foreground/60 mt-1">
                            {format(new Date(event.fecha), "dd/MM/yyyy HH:mm", { locale: es })}
                          </p>
                        </div>
                        <Badge variant="outline" className="text-[10px] h-5 self-start flex-shrink-0">
                          {event.modulo}
                        </Badge>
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
