import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { useDebounce } from "@/hooks/useDebounce";
import { useUbicaciones } from "@/hooks/useUbicaciones";
import { findAlmacenRoot } from "@/lib/almacenes";
import { Search, Package, MapPin, AlertTriangle, CheckCircle2 } from "lucide-react";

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
  }) => void;
}

export default function DisfrazPicker({ almacenOperativoId, onSelect }: Props) {
  const [search, setSearch] = useState("");
  const debounced = useDebounce(search, 300);
  const { data: ubicaciones = [] } = useUbicaciones();

  const { data: disfraces = [], isLoading } = useQuery({
    queryKey: ["disfraces-disponibles", debounced],
    queryFn: async () => {
      let q = supabase
        .from("disfraces")
        .select("id, sku, nombre, talla, ubicacion_id, imagen_url, condicion_general, estado_alquiler")
        .eq("activo", true)
        .in("estado_alquiler", ["disponible", "nuevo"])
        .limit(50);
      if (debounced) {
        q = q.or(`sku.ilike.%${debounced}%,nombre.ilike.%${debounced}%`);
      }
      const { data, error } = await q;
      if (error) throw error;
      return data as any[];
    },
  });

  return (
    <div className="space-y-3">
      <div className="relative">
        <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
        <Input
          autoFocus
          placeholder="Buscar por SKU o nombre…"
          value={search}
          onChange={(e) => setSearch(e.target.value.toUpperCase())}
          className="pl-9"
        />
      </div>

      <div className="max-h-[420px] space-y-2 overflow-y-auto pr-1">
        {isLoading && <p className="text-sm text-muted-foreground py-4 text-center">Cargando…</p>}
        {!isLoading && disfraces.length === 0 && (
          <p className="text-sm text-muted-foreground py-4 text-center">
            {debounced ? "Sin resultados disponibles" : "Escribe para buscar disfraces disponibles"}
          </p>
        )}
        {disfraces.map((d) => {
          const almacen = findAlmacenRoot(ubicaciones, d.ubicacion_id);
          const requiereTraslado = almacenOperativoId !== null && almacen && almacen.id !== almacenOperativoId;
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
                })
              }
              className="w-full rounded-lg border border-border bg-card p-3 text-left hover:border-primary hover:bg-accent/30 transition-colors"
            >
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
                  </div>
                </div>
                <div className="shrink-0 flex flex-col items-end gap-1">
                  {d.estado_alquiler === "nuevo" && (
                    <Badge variant="outline" className="border-info text-info">Nuevo</Badge>
                  )}
                  {requiereTraslado ? (
                    <Badge variant="outline" className="border-warning text-warning gap-1">
                      <AlertTriangle className="h-3 w-3" /> Traslado
                    </Badge>
                  ) : (
                    <Badge variant="outline" className="border-success text-success gap-1">
                      <CheckCircle2 className="h-3 w-3" /> Mismo almacén
                    </Badge>
                  )}
                </div>
              </div>
            </button>
          );
        })}
      </div>
    </div>
  );
}
