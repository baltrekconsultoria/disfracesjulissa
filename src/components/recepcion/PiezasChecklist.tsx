import { useState, useEffect } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { CheckCircle2, AlertTriangle, DollarSign } from "lucide-react";
import type { PiezaInspeccion } from "@/hooks/useAlquileres";

interface Pieza {
  id: string;
  nombre_pieza: string;
  estado_pieza: string;
  observaciones: string | null;
  orden: number;
}

interface PiezasChecklistProps {
  piezas: Pieza[];
  loading: boolean;
  onInspeccionChange: (inspeccion: PiezaInspeccion[], cobroAdicional: number | null) => void;
}

export default function PiezasChecklist({ piezas, loading, onInspeccionChange }: PiezasChecklistProps) {
  const [inspeccion, setInspeccion] = useState<Record<string, { estado: "ok" | "dañado"; observacion: string }>>({});
  const [cobroAdicional, setCobroAdicional] = useState<string>("");

  // Initialize all pieces as "ok"
  useEffect(() => {
    if (piezas.length > 0) {
      const initial: Record<string, { estado: "ok" | "dañado"; observacion: string }> = {};
      piezas.forEach((p) => {
        initial[p.id] = { estado: "ok", observacion: "" };
      });
      setInspeccion(initial);
    }
  }, [piezas]);

  // Notify parent on changes
  useEffect(() => {
    const arr: PiezaInspeccion[] = Object.entries(inspeccion).map(([id, val]) => ({
      id,
      estado: val.estado,
      observacion: val.observacion || undefined,
    }));
    const cobro = cobroAdicional ? parseFloat(cobroAdicional) : null;
    onInspeccionChange(arr, cobro && !isNaN(cobro) ? cobro : null);
  }, [inspeccion, cobroAdicional]);

  const hayDanos = Object.values(inspeccion).some((v) => v.estado === "dañado");

  const toggleEstado = (id: string) => {
    setInspeccion((prev) => ({
      ...prev,
      [id]: {
        ...prev[id],
        estado: prev[id]?.estado === "ok" ? "dañado" : "ok",
        observacion: prev[id]?.estado === "ok" ? prev[id]?.observacion : "",
      },
    }));
  };

  const setObservacion = (id: string, obs: string) => {
    setInspeccion((prev) => ({
      ...prev,
      [id]: { ...prev[id], observacion: obs },
    }));
  };

  if (loading) {
    return <p className="text-sm text-muted-foreground py-2">Cargando piezas...</p>;
  }

  if (piezas.length === 0) {
    return <p className="text-sm text-muted-foreground py-2">Este disfraz no tiene piezas registradas.</p>;
  }

  return (
    <div className="space-y-3">
      <Label className="text-sm font-semibold flex items-center gap-2">
        Inspección de Piezas
        {hayDanos && (
          <Badge variant="outline" className="bg-warning/10 text-warning border-warning/20 text-xs">
            Daños detectados
          </Badge>
        )}
      </Label>

      <div className="border rounded-lg divide-y">
        {piezas.map((pieza) => {
          const estado = inspeccion[pieza.id]?.estado ?? "ok";
          const isDamaged = estado === "dañado";

          return (
            <div key={pieza.id} className="p-3 space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-sm font-medium">{pieza.nombre_pieza}</span>
                <div className="flex gap-1">
                  <Button
                    type="button"
                    size="sm"
                    variant={!isDamaged ? "default" : "outline"}
                    className={!isDamaged ? "bg-success hover:bg-success/90 text-success-foreground" : ""}
                    onClick={() => !isDamaged || toggleEstado(pieza.id)}
                  >
                    <CheckCircle2 className="h-3.5 w-3.5 mr-1" />
                    OK
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant={isDamaged ? "default" : "outline"}
                    className={isDamaged ? "bg-warning hover:bg-warning/90 text-warning-foreground" : ""}
                    onClick={() => isDamaged || toggleEstado(pieza.id)}
                  >
                    <AlertTriangle className="h-3.5 w-3.5 mr-1" />
                    Dañado
                  </Button>
                </div>
              </div>
              {isDamaged && (
                <Textarea
                  placeholder="Descripción del daño (opcional)..."
                  value={inspeccion[pieza.id]?.observacion || ""}
                  onChange={(e) => setObservacion(pieza.id, e.target.value)}
                  rows={2}
                  className="text-sm"
                />
              )}
            </div>
          );
        })}
      </div>

      {hayDanos && (
        <div className="bg-warning/5 border border-warning/20 rounded-lg p-4 space-y-2">
          <Label className="text-sm font-semibold flex items-center gap-2">
            <DollarSign className="h-4 w-4 text-warning" />
            Cobro adicional por daños (opcional)
          </Label>
          <Input
            type="number"
            min="0"
            step="0.01"
            placeholder="S/ 0.00"
            value={cobroAdicional}
            onChange={(e) => setCobroAdicional(e.target.value)}
            className="max-w-48"
          />
        </div>
      )}
    </div>
  );
}
