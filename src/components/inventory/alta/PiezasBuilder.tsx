import { Plus, Trash2, ArrowUp, ArrowDown, GripVertical, PenLine, Search, X } from "lucide-react";
import { useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from "@/components/ui/select";
import {
  Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription,
} from "@/components/ui/dialog";
import { PIEZA_ESTADOS, PIEZAS_VESTUARIO, type PiezaEstado } from "@/hooks/useDisfraces";
import { useTaxonomiaValues } from "@/hooks/useTaxonomias";

const PIEZAS_MUNECO = [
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
  categoria?: string;
}

let counter = 0;
export function createEmptyPieza(nombre = ""): PiezaDraft {
  return { key: `p-${++counter}`, nombre_pieza: nombre, estado_pieza: "ok", observaciones: "" };
}

export default function PiezasBuilder({ piezas, onChange, categoria = "vestuario" }: Props) {
  const [dialogOpen, setDialogOpen] = useState(false);
  const [query, setQuery] = useState("");
  const piezasDb = useTaxonomiaValues("pieza");
  const piezasList = categoria === "vestuario"
    ? (piezasDb.length > 0 ? piezasDb : PIEZAS_VESTUARIO)
    : PIEZAS_MUNECO;

  const filtered = useMemo(() => {
    const sorted = [...piezasList].sort((a, b) => a.localeCompare(b, "es"));
    if (!query.trim()) return sorted;
    const q = query.toLowerCase();
    return sorted.filter((p) => p.toLowerCase().includes(q));
  }, [piezasList, query]);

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
    setQuery("");
    setDialogOpen(false);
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
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="flex-1"
          onClick={() => { setQuery(""); setDialogOpen(true); }}
        >
          <Plus className="h-4 w-4 mr-1" /> Agregar Pieza
        </Button>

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

      <Dialog open={dialogOpen} onOpenChange={(o) => { setDialogOpen(o); if (!o) setQuery(""); }}>
        <DialogContent className="max-w-2xl max-h-[85vh] flex flex-col p-0 gap-0">
          <DialogHeader className="px-5 pt-5 pb-3 border-b">
            <DialogTitle>Seleccionar pieza</DialogTitle>
            <DialogDescription>
              {filtered.length} de {piezasList.length} piezas disponibles
            </DialogDescription>
          </DialogHeader>

          <div className="px-5 py-3 border-b">
            <div className="relative">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
              <Input
                autoFocus
                placeholder="Buscar pieza..."
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                className="pl-9 pr-9"
              />
              {query && (
                <button
                  type="button"
                  onClick={() => setQuery("")}
                  className="absolute right-2 top-1/2 -translate-y-1/2 p-1 rounded-md hover:bg-muted"
                  aria-label="Limpiar búsqueda"
                >
                  <X className="h-3.5 w-3.5 text-muted-foreground" />
                </button>
              )}
            </div>
          </div>

          <div className="flex-1 overflow-y-auto px-3 py-3">
            {filtered.length === 0 ? (
              <p className="text-sm text-muted-foreground text-center py-8">
                No se encontró ninguna pieza con "{query}"
              </p>
            ) : (
              <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-1.5">
                {filtered.map((nombre) => (
                  <button
                    key={nombre}
                    type="button"
                    className="flex items-center justify-center text-center px-2 py-2.5 text-xs sm:text-sm leading-tight rounded-md border bg-background hover:bg-accent hover:text-accent-foreground hover:border-accent transition-colors min-h-[44px] break-words"
                    onClick={() => addFromList(nombre)}
                  >
                    {nombre}
                  </button>
                ))}
              </div>
            )}
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
