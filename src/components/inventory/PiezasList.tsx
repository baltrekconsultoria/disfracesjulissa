import { useState } from "react";
import { Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { usePiezas, useCreatePieza, useDeletePieza, PIEZA_ESTADOS } from "@/hooks/useDisfraces";
import type { PiezaEstado } from "@/hooks/useDisfraces";
import { cn } from "@/lib/utils";

const ESTADO_COLORS: Record<PiezaEstado, string> = {
  ok: "text-success",
  "dañado": "text-destructive",
  perdido: "text-warning",
  en_reparacion: "text-info",
};

export default function PiezasList({ disfrazId }: { disfrazId: string }) {
  const { data: piezas, isLoading } = usePiezas(disfrazId);
  const createPieza = useCreatePieza();
  const deletePieza = useDeletePieza();
  const [newName, setNewName] = useState("");

  const handleAdd = async () => {
    if (!newName.trim()) return;
    await createPieza.mutateAsync({
      disfraz_id: disfrazId,
      nombre_pieza: newName.trim(),
      estado_pieza: "ok",
      observaciones: null,
      orden: (piezas?.length ?? 0) + 1,
    });
    setNewName("");
  };

  return (
    <div>
      <p className="text-xs font-medium text-muted-foreground uppercase tracking-wider mb-2">
        Piezas ({piezas?.length ?? 0})
      </p>

      {isLoading ? (
        <div className="h-8 w-full animate-pulse rounded bg-muted" />
      ) : piezas && piezas.length > 0 ? (
        <ul className="space-y-1.5">
          {piezas.map((p) => (
            <li key={p.id} className="flex items-center justify-between text-sm rounded-md px-2 py-1.5 bg-muted/40">
              <span>{p.nombre_pieza}</span>
              <div className="flex items-center gap-2">
                <span className={cn("text-xs font-medium", ESTADO_COLORS[p.estado_pieza])}>
                  {PIEZA_ESTADOS.find((e) => e.value === p.estado_pieza)?.label}
                </span>
                <Button
                  variant="ghost"
                  size="sm"
                  className="h-6 w-6 p-0 text-muted-foreground hover:text-destructive"
                  onClick={() => deletePieza.mutate({ id: p.id, disfrazId })}
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </Button>
              </div>
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-xs text-muted-foreground italic">Sin piezas registradas</p>
      )}

      <div className="flex gap-2 mt-2">
        <Input
          placeholder="Nueva pieza..."
          value={newName}
          onChange={(e) => setNewName(e.target.value)}
          className="h-8 text-sm"
          onKeyDown={(e) => e.key === "Enter" && (e.preventDefault(), handleAdd())}
        />
        <Button size="sm" variant="outline" className="h-8" onClick={handleAdd} disabled={createPieza.isPending || !newName.trim()}>
          <Plus className="h-3.5 w-3.5" />
        </Button>
      </div>
    </div>
  );
}
