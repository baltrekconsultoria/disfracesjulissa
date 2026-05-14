import { Plus, Trash2, ArrowUp, ArrowDown, GripVertical, PenLine } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from "@/components/ui/select";
import {
  Popover, PopoverContent, PopoverTrigger,
} from "@/components/ui/popover";
import { PIEZA_ESTADOS, PIEZAS_VESTUARIO, type PiezaEstado } from "@/hooks/useDisfraces";

const PIEZAS_MUNECO = [
  "BLUSA", "CABEZA", "CAMISA", "CAPUCHA", "CASACA", "CHALECO",
  "CHAQUETA", "CORREA", "CUERPO", "ENTERIZO", "GORRO", "GUANTES",
  "OVEROL", "PANTALÓN", "POLO", "SHORT", "TÚNICA", "VESTIDO", "ZAPATOS",
];
  "BLUSA", "CABEZA", "CAMISA", "CAPUCHA", "CASACA", "CHALECO",
  "CHAQUETA", "CORREA", "CUERPO", "ENTERIZO", "GORRO", "GUANTES",
  "OVEROL", "PANTALÓN", "POLO", "SHORT", "TÚNICA", "VESTIDO", "ZAPATOS",
];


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
export function createEmptyPieza(nombre = ""): PiezaDraft {
  return { key: `p-${++counter}`, nombre_pieza: nombre, estado_pieza: "ok", observaciones: "" };
}

export default function PiezasBuilder({ piezas, onChange }: Props) {
  const [popoverOpen, setPopoverOpen] = useState(false);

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

  const addFromList = (nombre: string) => {
    onChange([...piezas, createEmptyPieza(nombre)]);
    setPopoverOpen(false);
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

      <div className="flex gap-2">
        <Popover open={popoverOpen} onOpenChange={setPopoverOpen}>
          <PopoverTrigger asChild>
            <Button type="button" variant="outline" size="sm" className="flex-1">
              <Plus className="h-4 w-4 mr-1" /> Agregar Pieza
            </Button>
          </PopoverTrigger>
          <PopoverContent className="w-[280px] sm:w-[360px] p-2" align="start">
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-0.5 max-h-[60vh] overflow-y-auto">
              {PIEZAS_PREDEFINIDAS.map((nombre) => (
                <button
                  key={nombre}
                  type="button"
                  className="text-center px-2 py-1.5 text-sm rounded-sm hover:bg-accent hover:text-accent-foreground transition-colors truncate"
                  onClick={() => addFromList(nombre)}
                >
                  {nombre}
                </button>
              ))}
            </div>
          </PopoverContent>
        </Popover>

        <Button
          type="button"
          variant="outline"
          size="sm"
          className="flex-1"
          onClick={() => onChange([...piezas, createEmptyPieza()])}
        >
          <PenLine className="h-4 w-4 mr-1" /> Agregar Artículo
        </Button>
      </div>
    </div>
  );
}