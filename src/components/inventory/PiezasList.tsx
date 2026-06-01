import { useState } from "react";
import { Plus, Trash2, ArrowUp, ArrowDown, Pencil, Check, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { usePiezas, useCreatePieza, useUpdatePieza, useDeletePieza, PIEZA_ESTADOS } from "@/hooks/useDisfraces";
import type { Pieza, PiezaEstado } from "@/hooks/useDisfraces";
import { cn } from "@/lib/utils";

const ESTADO_COLORS: Record<PiezaEstado, string> = {
  ok: "text-success",
  "dañado": "text-destructive",
  perdido: "text-warning",
  en_reparacion: "text-info",
};

export default function PiezasList({ disfrazId, readonly = false }: { disfrazId: string; readonly?: boolean }) {
  const { data: piezas, isLoading } = usePiezas(disfrazId);
  const createPieza = useCreatePieza();
  const updatePieza = useUpdatePieza();
  const deletePieza = useDeletePieza();
  const [newName, setNewName] = useState("");
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editEstado, setEditEstado] = useState<PiezaEstado>("ok");
  const [editObs, setEditObs] = useState("");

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

  const startEdit = (p: Pieza) => {
    setEditingId(p.id);
    setEditEstado(p.estado_pieza);
    setEditObs(p.observaciones ?? "");
  };

  const saveEdit = async () => {
    if (!editingId) return;
    await updatePieza.mutateAsync({
      id: editingId,
      estado_pieza: editEstado,
      observaciones: editObs.trim() || null,
    });
    setEditingId(null);
  };

  const handleReorder = async (pieza: Pieza, direction: "up" | "down") => {
    if (!piezas) return;
    const idx = piezas.findIndex((p) => p.id === pieza.id);
    const swapIdx = direction === "up" ? idx - 1 : idx + 1;
    if (swapIdx < 0 || swapIdx >= piezas.length) return;

    const other = piezas[swapIdx];
    // Swap orden values
    await Promise.all([
      updatePieza.mutateAsync({ id: pieza.id, orden: other.orden }),
      updatePieza.mutateAsync({ id: other.id, orden: pieza.orden }),
    ]);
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
          {piezas.map((p, idx) => (
            <li key={p.id} className="rounded-md px-2 py-1.5 bg-muted/40">
              {editingId === p.id ? (
                <div className="space-y-2">
                  <div className="flex items-center gap-2">
                    <span className="text-sm font-medium flex-1">{p.nombre_pieza}</span>
                    <Select value={editEstado} onValueChange={(v) => setEditEstado(v as PiezaEstado)}>
                      <SelectTrigger className="w-[140px] h-7 text-xs">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {PIEZA_ESTADOS.map((e) => <SelectItem key={e.value} value={e.value}>{e.label}</SelectItem>)}
                      </SelectContent>
                    </Select>
                    <Button variant="ghost" size="sm" className="h-6 w-6 p-0 text-success" onClick={saveEdit} disabled={updatePieza.isPending}>
                      <Check className="h-3.5 w-3.5" />
                    </Button>
                    <Button variant="ghost" size="sm" className="h-6 w-6 p-0" onClick={() => setEditingId(null)}>
                      <X className="h-3.5 w-3.5" />
                    </Button>
                  </div>
                  <Textarea
                    placeholder="Observaciones..."
                    value={editObs}
                    onChange={(e) => setEditObs(e.target.value.toUpperCase())}
                    className="text-xs h-16"
                    maxLength={500}
                  />
                </div>
              ) : (
                <div className="flex items-center justify-between">
                  <div className="flex-1">
                    <span className="text-sm">{p.nombre_pieza}</span>
                    {p.observaciones && (
                      <p className="text-xs text-muted-foreground italic mt-0.5">{p.observaciones}</p>
                    )}
                  </div>
                  <div className="flex items-center gap-1.5">
                    <span className={cn("text-xs font-medium", ESTADO_COLORS[p.estado_pieza])}>
                      {PIEZA_ESTADOS.find((e) => e.value === p.estado_pieza)?.label}
                    </span>
                    {!readonly && (
                      <>
                        <Button variant="ghost" size="sm" className="h-6 w-6 p-0 text-muted-foreground" onClick={() => handleReorder(p, "up")} disabled={idx === 0}>
                          <ArrowUp className="h-3 w-3" />
                        </Button>
                        <Button variant="ghost" size="sm" className="h-6 w-6 p-0 text-muted-foreground" onClick={() => handleReorder(p, "down")} disabled={idx === piezas.length - 1}>
                          <ArrowDown className="h-3 w-3" />
                        </Button>
                        <Button variant="ghost" size="sm" className="h-6 w-6 p-0 text-muted-foreground" onClick={() => startEdit(p)}>
                          <Pencil className="h-3 w-3" />
                        </Button>
                        <Button variant="ghost" size="sm" className="h-6 w-6 p-0 text-muted-foreground hover:text-destructive" onClick={() => deletePieza.mutate({ id: p.id, disfrazId })}>
                          <Trash2 className="h-3.5 w-3.5" />
                        </Button>
                      </>
                    )}
                  </div>
                </div>
              )}
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-xs text-muted-foreground italic">Sin piezas registradas</p>
      )}

      {!readonly && (
        <div className="flex gap-2 mt-2">
          <Input
            placeholder="Nueva pieza..."
            value={newName}
            onChange={(e) => setNewName(e.target.value.toUpperCase())}
            className="h-8 text-sm"
            maxLength={200}
            onKeyDown={(e) => e.key === "Enter" && (e.preventDefault(), handleAdd())}
          />
          <Button size="sm" variant="outline" className="h-8" onClick={handleAdd} disabled={createPieza.isPending || !newName.trim()}>
            <Plus className="h-3.5 w-3.5" />
          </Button>
        </div>
      )}
    </div>
  );
}
