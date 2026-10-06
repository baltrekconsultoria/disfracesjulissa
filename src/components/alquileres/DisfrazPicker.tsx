import { useEffect, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { useDebounce } from "@/hooks/useDebounce";
import { useUbicaciones } from "@/hooks/useUbicaciones";
import { findAlmacenRoot } from "@/lib/almacenes";
import { extractDisfrazIdFromScan } from "@/hooks/useScannerInput";
import { toast } from "sonner";
import EstadoBadge from "@/components/inventory/EstadoBadge";
import CameraScanButton from "@/components/scanner/CameraScanButton";
import { Search, Package, MapPin, AlertTriangle, CheckCircle2, Ban } from "lucide-react";

interface Props {
  almacenOperativoId: string | null;
  onSelect: (disfraz: {
    id: string;
    sku: string;
    nombre: string;
    talla: string | null;
    ubicacion_id: string | null;
    almacen_id: string | null;
    almacen_nombre: string | null;
    requiere_traslado: boolean;
    precio_alquiler: number | null;
  }) => void;
  /** Disfraz a agregar automáticamente al abrir (ej. recién creado con "Guardar y alquilar"). */
  initialDisfrazId?: string | null;
}

const ALQUILABLE = new Set(["disponible", "nuevo"]);

export default function DisfrazPicker({ almacenOperativoId, onSelect, initialDisfrazId }: Props) {
  const [search, setSearch] = useState("");
  const debounced = useDebounce(search, 300);
  const { data: ubicaciones = [] } = useUbicaciones();

  const { data: disfraces = [], isLoading } = useQuery({
    queryKey: ["disfraces-buscador-contrato", debounced],
    queryFn: async () => {
      let q = supabase
        .from("disfraces")
        .select("id, sku, nombre, talla, ubicacion_id, imagen_url, condicion_general, estado_alquiler, precio_alquiler")
        .eq("activo", true)
        .limit(50);
      if (debounced) {
        q = q.or(`sku.ilike.%${debounced}%,nombre.ilike.%${debounced}%`);
      }
      const { data, error } = await q;
      if (error) throw error;
      return data as any[];
    },
  });

  const processScan = async (raw: string) => {
    const id = extractDisfrazIdFromScan(raw);
    if (!id) {
      toast.error("QR no reconocido");
      return;
    }
    const { data, error } = await supabase
      .from("disfraces")
      .select("id, sku, nombre, talla, ubicacion_id, estado_alquiler, precio_alquiler, activo")
      .eq("id", id)
      .maybeSingle();
    if (error || !data) {
      toast.error("Disfraz no encontrado");
      return;
    }
    if (!data.activo || !ALQUILABLE.has(data.estado_alquiler)) {
      toast.error(`Disfraz no alquilable (${data.estado_alquiler})`);
      return;
    }
    const almacen = findAlmacenRoot(ubicaciones, data.ubicacion_id);
    const requiereTraslado = almacenOperativoId !== null && almacen && almacen.id !== almacenOperativoId;
    onSelect({
      id: data.id,
      sku: data.sku,
      nombre: data.nombre,
      talla: data.talla,
      ubicacion_id: data.ubicacion_id,
      almacen_id: almacen?.id ?? null,
      almacen_nombre: almacen?.nombre ?? null,
      requiere_traslado: !!requiereTraslado,
      precio_alquiler: data.precio_alquiler != null ? Number(data.precio_alquiler) : null,
    });
  };

  const initialDone = useRef<string | null>(null);
  useEffect(() => {
    if (!initialDisfrazId || initialDone.current === initialDisfrazId || ubicaciones.length === 0) return;
    initialDone.current = initialDisfrazId;
    void processScan(initialDisfrazId);
  }, [initialDisfrazId, ubicaciones.length]);

  return (
    <div className="space-y-3">
      <div className="flex items-center gap-2">
        <div className="relative flex-1">
          <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            autoFocus
            placeholder="Buscar por SKU, nombre o escanear QR…"
            value={search}
            onChange={(e) => setSearch(e.target.value.toUpperCase())}
            onKeyDown={async (e) => {
              if (e.key !== "Enter" && e.key !== "Tab") return;
              const raw = (e.target as HTMLInputElement).value;
              if (!extractDisfrazIdFromScan(raw)) return;
              e.preventDefault();
              await processScan(raw);
            }}
            className="pl-9"
          />
        </div>
        <CameraScanButton onScan={(raw) => processScan(raw)} />
      </div>

      <div className="max-h-[420px] space-y-2 overflow-y-auto pr-1">
        {isLoading && <p className="text-sm text-muted-foreground py-4 text-center">Cargando…</p>}
        {!isLoading && disfraces.length === 0 && (
          <p className="text-sm text-muted-foreground py-4 text-center">
            {debounced ? "Sin resultados" : "Escribe para buscar disfraces"}
          </p>
        )}
        {disfraces.map((d) => {
          const almacen = findAlmacenRoot(ubicaciones, d.ubicacion_id);
          const requiereTraslado = almacenOperativoId !== null && almacen && almacen.id !== almacenOperativoId;
          const alquilable = ALQUILABLE.has(d.estado_alquiler);
          const precio = d.precio_alquiler != null ? Number(d.precio_alquiler) : null;

          const content = (
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-start gap-3 min-w-0 flex-1">
                <div className="h-12 w-12 rounded-md bg-muted flex items-center justify-center shrink-0">
                  {d.imagen_url ? (
                    <img src={d.imagen_url} alt="" className="h-full w-full object-cover rounded-md" />
                  ) : (
                    <Package className="h-5 w-5 text-muted-foreground" />
                  )}
                </div>
                <div className="min-w-0">
                  <p className="font-medium truncate">{d.nombre}</p>
                  <p className="text-xs text-muted-foreground">
                    {d.sku} · Talla {d.talla ?? "—"}
                  </p>
                  <p className="text-xs text-muted-foreground flex items-center gap-1 mt-1">
                    <MapPin className="h-3 w-3" />
                    {almacen?.nombre ?? "Sin almacén"}
                  </p>
                  {precio != null && (
                    <p className="text-xs font-medium text-primary mt-1">
                      S/ {precio.toFixed(2)}
                    </p>
                  )}
                </div>
              </div>
              <div className="shrink-0 flex flex-col items-end gap-1">
                <EstadoBadge estado={d.estado_alquiler} />
                {alquilable ? (
                  requiereTraslado ? (
                    <Badge variant="outline" className="border-warning text-warning gap-1">
                      <AlertTriangle className="h-3 w-3" /> Traslado
                    </Badge>
                  ) : (
                    <Badge variant="outline" className="border-success text-success gap-1">
                      <CheckCircle2 className="h-3 w-3" /> Mismo almacén
                    </Badge>
                  )
                ) : (
                  <Badge variant="outline" className="border-destructive text-destructive gap-1">
                    <Ban className="h-3 w-3" /> No alquilable
                  </Badge>
                )}
              </div>
            </div>
          );

          if (!alquilable) {
            return (
              <div
                key={d.id}
                className="w-full rounded-lg border border-border bg-card p-3 text-left opacity-60 cursor-not-allowed"
                title={`Estado actual: ${d.estado_alquiler}`}
              >
                {content}
              </div>
            );
          }

          return (
            <button
              key={d.id}
              type="button"
              onClick={() =>
                onSelect({
                  id: d.id,
                  sku: d.sku,
                  nombre: d.nombre,
                  talla: d.talla,
                  ubicacion_id: d.ubicacion_id,
                  almacen_id: almacen?.id ?? null,
                  almacen_nombre: almacen?.nombre ?? null,
                  requiere_traslado: !!requiereTraslado,
                  precio_alquiler: precio,
                })
              }
              className="w-full rounded-lg border border-border bg-card p-3 text-left hover:border-primary hover:bg-accent/30 transition-colors"
            >
              {content}
            </button>
          );
        })}
      </div>
    </div>
  );
}
