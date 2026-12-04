import { useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Loader2 } from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { supabase } from "@/integrations/supabase/client";
import { parsearPiezas } from "@/lib/importarInventario";
import UbicacionQuickSelect from "./alta/UbicacionQuickSelect";

interface Fila { id: string; sku: string; nombre: string; talla: string | null; ubicacion: string | null; piezas: number }

/** Disfraces nuevos sin actividad a los que les falta ubicación o piezas. */
async function fetchPendientes(importacionId?: string | null): Promise<Fila[]> {
  let q = supabase.from("disfraces")
    .select("id, sku, nombre, talla, ubicacion_id, ubicaciones(path), piezas(count)")
    .eq("activo", true).eq("estado_alquiler", "nuevo")
    .order("created_at", { ascending: false }).limit(1000);
  if (importacionId) q = q.eq("importacion_id", importacionId);
  const { data, error } = await q;
  if (error) throw error;
  return (data as any[])
    .map((d) => ({ id: d.id, sku: d.sku, nombre: d.nombre, talla: d.talla, ubicacion: d.ubicaciones?.path ?? null, piezas: d.piezas?.[0]?.count ?? 0 }))
    .filter((d) => !d.ubicacion || d.piezas === 0);
}

export default function CompletarDisfracesDialog({ open, onClose, importacionId }: { open: boolean; onClose: () => void; importacionId?: string | null }) {
  const qc = useQueryClient();
  const key = ["disfraces-pendientes-completar", importacionId ?? "todos"];
  const { data: filas = [], isLoading } = useQuery({ queryKey: key, queryFn: () => fetchPendientes(importacionId), enabled: open });
  const [sel, setSel] = useState<Set<string>>(new Set());
  const [ubId, setUbId] = useState<string | null>(null);
  const [piezasTxt, setPiezasTxt] = useState("");
  const [guardando, setGuardando] = useState(false);

  const pz = useMemo(() => parsearPiezas(piezasTxt), [piezasTxt]);
  const todos = filas.length > 0 && sel.size === filas.length;
  const toggle = (id: string) => setSel((s) => { const n = new Set(s); n.has(id) ? n.delete(id) : n.add(id); return n; });
  const cerrar = () => { if (guardando) return; setSel(new Set()); setUbId(null); setPiezasTxt(""); onClose(); };

  const aplicar = async () => {
    setGuardando(true);
    const { data, error } = await supabase.rpc("completar_disfraces_masivo", { _ids: Array.from(sel), _ubicacion_id: ubId, _piezas: pz.piezas });
    setGuardando(false);
    if (error) { toast.error(error.message); return; }
    const d = data as any;
    toast.success(`Listo: ${d.ubicaciones} con ubicación nueva y ${d.piezas} piezas agregadas.`
      + (d.omitidos ? ` ${d.omitidos} no se tocaron porque ya tienen actividad.` : ""));
    setSel(new Set()); setUbId(null); setPiezasTxt("");
    qc.invalidateQueries({ queryKey: ["disfraces-pendientes-completar"] });
    qc.invalidateQueries({ queryKey: ["disfraces"] });
  };

  const puedeAplicar = sel.size > 0 && (ubId || pz.piezas.length > 0) && !pz.errores.length && !guardando;

  return (
    <Dialog open={open} onOpenChange={(o) => !o && cerrar()}>
      <DialogContent className="max-w-4xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Completar disfraces nuevos</DialogTitle>
          <DialogDescription>
            Disfraces en estado «Nuevo» a los que les falta ubicación o piezas. Elige varios y complétalos de una vez.
            Las piezas solo se agregan a los que todavía no tienen ninguna.
          </DialogDescription>
        </DialogHeader>

        <div className="grid gap-4 rounded-xl border bg-muted/30 p-4 md:grid-cols-2">
          <div className="space-y-2">
            <Label>Ubicación (opcional)</Label>
            <UbicacionQuickSelect value={ubId} onChange={(id) => setUbId(id)} />
          </div>
          <div className="space-y-2">
            <Label htmlFor="piezas-masivo">Piezas (opcional)</Label>
            <Input id="piezas-masivo" value={piezasTxt} onChange={(e) => setPiezasTxt(e.target.value)} placeholder="CAPA, MÁSCARA, GUANTES (2)" />
            {pz.errores.map((e) => <p key={e} className="text-xs text-destructive">{e}</p>)}
            {pz.piezas.length > 0 && !pz.errores.length && (
              <p className="text-xs text-muted-foreground">{pz.piezas.length} piezas por disfraz</p>
            )}
          </div>
        </div>

        {isLoading ? (
          <div className="flex justify-center py-10"><Loader2 className="h-6 w-6 animate-spin text-muted-foreground" /></div>
        ) : filas.length === 0 ? (
          <p className="py-10 text-center text-sm text-muted-foreground">No hay disfraces nuevos pendientes de completar.</p>
        ) : (
          <div className="max-h-[40vh] overflow-auto rounded-lg border">
            <Table>
              <TableHeader><TableRow>
                <TableHead className="w-10"><Checkbox aria-label="Seleccionar todos" checked={todos} onCheckedChange={(v) => setSel(v ? new Set(filas.map((f) => f.id)) : new Set())} /></TableHead>
                <TableHead>SKU</TableHead><TableHead>Nombre</TableHead><TableHead>Talla</TableHead><TableHead>Ubicación</TableHead><TableHead>Piezas</TableHead>
              </TableRow></TableHeader>
              <TableBody>
                {filas.map((f) => (
                  <TableRow key={f.id} data-state={sel.has(f.id) ? "selected" : undefined}>
                    <TableCell><Checkbox aria-label={`Seleccionar ${f.sku}`} checked={sel.has(f.id)} onCheckedChange={() => toggle(f.id)} /></TableCell>
                    <TableCell className="font-mono text-xs">{f.sku}</TableCell>
                    <TableCell className="font-medium">{f.nombre}</TableCell>
                    <TableCell>{f.talla ?? "—"}</TableCell>
                    <TableCell className="text-xs">{f.ubicacion ?? <Badge variant="outline" className="text-warning">Sin ubicación</Badge>}</TableCell>
                    <TableCell>{f.piezas ? f.piezas : <Badge variant="outline" className="text-warning">Sin piezas</Badge>}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        )}

        <DialogFooter className="gap-2 sm:gap-2">
          <Button variant="ghost" onClick={cerrar}>Cerrar</Button>
          <Button onClick={aplicar} disabled={!puedeAplicar}>
            {guardando && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
            Aplicar a {sel.size} seleccionados
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
