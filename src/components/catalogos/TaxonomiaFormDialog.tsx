import { useEffect, useState } from "react";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";
import { useCreateTaxonomia, useUpdateTaxonomia, type Taxonomia, type TaxonomiaTipo } from "@/hooks/useTaxonomias";

interface Props {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  tipo: TaxonomiaTipo;
  parent?: string | null;
  editing?: Taxonomia | null;
}

export default function TaxonomiaFormDialog({ open, onOpenChange, tipo, parent, editing }: Props) {
  const [valor, setValor] = useState("");
  const [orden, setOrden] = useState<number>(0);
  const createMut = useCreateTaxonomia();
  const updateMut = useUpdateTaxonomia();

  useEffect(() => {
    if (open) {
      setValor(editing?.valor ?? "");
      setOrden(editing?.orden ?? 0);
    }
  }, [open, editing]);

  const handleSave = async () => {
    const v = valor.trim();
    if (!v) return;
    if (editing) {
      await updateMut.mutateAsync({ id: editing.id, valor: v, orden });
    } else {
      await createMut.mutateAsync({ tipo, valor: v, parent_valor: parent ?? null, orden });
    }
    onOpenChange(false);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{editing ? "Editar valor" : "Agregar valor"}</DialogTitle>
        </DialogHeader>
        <div className="space-y-4 py-2">
          <div className="space-y-2">
            <Label htmlFor="valor">Valor</Label>
            <Input
              id="valor"
              value={valor}
              onChange={(e) => setValor(e.target.value.toUpperCase())}
              placeholder="Ej: NUEVA CATEGORÍA"
              autoFocus
            />
            <p className="text-xs text-muted-foreground">Se guardará en mayúsculas.</p>
          </div>
          <div className="space-y-2">
            <Label htmlFor="orden">Orden</Label>
            <Input
              id="orden"
              type="number"
              value={orden}
              onChange={(e) => setOrden(parseInt(e.target.value || "0", 10))}
            />
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>Cancelar</Button>
          <Button onClick={handleSave} disabled={!valor.trim() || createMut.isPending || updateMut.isPending}>
            {editing ? "Guardar" : "Agregar"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
