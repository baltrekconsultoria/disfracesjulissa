import { useMemo, useState } from "react";
import { Plus, Pencil, Search } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { useTaxonomias, useToggleTaxonomia, type Taxonomia, type TaxonomiaTipo } from "@/hooks/useTaxonomias";
import TaxonomiaFormDialog from "./TaxonomiaFormDialog";

interface Props {
  tipo: TaxonomiaTipo;
  parent?: string | null;
  titulo: string;
}

export default function TaxonomiaTable({ tipo, parent, titulo }: Props) {
  const { data = [], isLoading } = useTaxonomias(tipo, { parent, soloActivos: false });
  const toggleMut = useToggleTaxonomia();
  const [search, setSearch] = useState("");
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editing, setEditing] = useState<Taxonomia | null>(null);

  const filtered = useMemo(() => {
    const s = search.trim().toUpperCase();
    if (!s) return data;
    return data.filter((t) => t.valor.includes(s));
  }, [data, search]);

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-4">
        <div>
          <h2 className="text-lg font-semibold">{titulo}</h2>
          <p className="text-sm text-muted-foreground">{data.length} valores · {data.filter((t) => t.activo).length} activos</p>
        </div>
        <Button onClick={() => { setEditing(null); setDialogOpen(true); }}>
          <Plus className="h-4 w-4 mr-1" /> Agregar
        </Button>
      </div>

      <div className="relative max-w-sm">
        <Search className="absolute left-2 top-2.5 h-4 w-4 text-muted-foreground" />
        <Input
          className="pl-8"
          placeholder="Buscar..."
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
      </div>

      <div className="border rounded-md">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Valor</TableHead>
              <TableHead className="w-24">Orden</TableHead>
              <TableHead className="w-24">Activo</TableHead>
              <TableHead className="w-20"></TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {isLoading ? (
              <TableRow><TableCell colSpan={4} className="text-center text-muted-foreground py-6">Cargando...</TableCell></TableRow>
            ) : filtered.length === 0 ? (
              <TableRow><TableCell colSpan={4} className="text-center text-muted-foreground py-6">Sin valores</TableCell></TableRow>
            ) : (
              filtered.map((t) => (
                <TableRow key={t.id} className={!t.activo ? "opacity-50" : undefined}>
                  <TableCell className="font-medium">{t.valor}</TableCell>
                  <TableCell>{t.orden}</TableCell>
                  <TableCell>
                    <Switch
                      checked={t.activo}
                      onCheckedChange={(v) => toggleMut.mutate({ id: t.id, activo: v })}
                    />
                  </TableCell>
                  <TableCell>
                    <Button size="icon" variant="ghost" onClick={() => { setEditing(t); setDialogOpen(true); }}>
                      <Pencil className="h-4 w-4" />
                    </Button>
                  </TableCell>
                </TableRow>
              ))
            )}
          </TableBody>
        </Table>
      </div>

      <TaxonomiaFormDialog
        open={dialogOpen}
        onOpenChange={setDialogOpen}
        tipo={tipo}
        parent={parent}
        editing={editing}
      />
    </div>
  );
}
