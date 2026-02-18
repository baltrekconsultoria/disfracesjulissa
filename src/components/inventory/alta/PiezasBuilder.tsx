import { Plus, Trash2, ArrowUp, ArrowDown, GripVertical } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from "@/components/ui/select";
import { PIEZA_ESTADOS, type PiezaEstado } from "@/hooks/useDisfraces";

export interface PiezaDraft {
  key: string;
  nombre_pieza: string;
  estado_pieza: PiezaEstado;
  observaciones: string;
}

interface Props {
  piezas: PiezaDraft[];
  onChange: (piezas: PiezaDraft[]) => void;
}

let counter = 0;
export function createEmptyPieza(): PiezaDraft {
  return { key: `p-${++counter}`, nombre_pieza: "", estado_pieza: "ok", observaciones: "" };
}

export default function PiezasBuilder({ piezas, onChange }: Props) {
  const update = (index: number, field: keyof PiezaDraft, value: string) => {
    const next = [...piezas];
    next[index] = { ...next[index], [field]: value };
    onChange(next);
  };

  const remove = (index: number) => {
    onChange(piezas.filter((_, i) => i !== index));
  };

  const move = (index: number, dir: -1 | 1) => {
    const target = index + dir;
    if (target < 0 || target >= piezas.length) return;
    const next = [...piezas];
    [next[index], next[target]] = [next[target], next[index]];
    onChange(next);
  };

  return (
    <div className="space-y-3">
      {piezas.length === 0 && (
        <p className="text-sm text-muted-foreground text-center py-4">
          Aún no has agregado piezas. Un disfraz puede tener múltiples piezas (vestido, corona, zapatos, etc.)
        </p>
      )}

      {piezas.map((p, i) => (
        <div key={p.key} className="flex items-start gap-2 p-3 rounded-lg border bg-card">
          <div className="flex flex-col gap-0.5 pt-1">
            <button
              type="button"
              disabled={i === 0}
              onClick={() => move(i, -1)}
              className="p-0.5 rounded hover:bg-muted disabled:opacity-30"
            >
              <ArrowUp className="h-3.5 w-3.5" />
            </button>
            <GripVertical className="h-3.5 w-3.5 text-muted-foreground mx-auto" />
            <button
              type="button"
              disabled={i === piezas.length - 1}
              onClick={() => move(i, 1)}
              className="p-0.5 rounded hover:bg-muted disabled:opacity-30"
            >
              <ArrowDown className="h-3.5 w-3.5" />
            </button>
          </div>

          <div className="flex-1 grid grid-cols-1 sm:grid-cols-3 gap-2">
            <Input
              placeholder="Nombre de pieza *"
              value={p.nombre_pieza}
              onChange={(e) => update(i, "nombre_pieza", e.target.value.toUpperCase())}
              className="sm:col-span-1"
            />
            <Select
              value={p.estado_pieza}
              onValueChange={(v) => update(i, "estado_pieza", v)}
            >
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {PIEZA_ESTADOS.map((e) => (
                  <SelectItem key={e.value} value={e.value}>{e.label}</SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Input
              placeholder="Observaciones (opcional)"
              value={p.observaciones}
              onChange={(e) => update(i, "observaciones", e.target.value.toUpperCase())}
            />
          </div>

          <Button
            type="button"
            variant="ghost"
            size="icon"
            className="shrink-0 text-destructive hover:text-destructive"
            onClick={() => remove(i)}
          >
            <Trash2 className="h-4 w-4" />
          </Button>
        </div>
      ))}

      <Button
        type="button"
        variant="outline"
        size="sm"
        className="w-full"
        onClick={() => onChange([...piezas, createEmptyPieza()])}
      >
        <Plus className="h-4 w-4 mr-1" /> Agregar Pieza
      </Button>
    </div>
  );
}
