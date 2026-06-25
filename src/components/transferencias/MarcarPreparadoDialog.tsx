import { useState, useMemo, useEffect } from "react";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { CheckCircle2, PackageCheck, AlertTriangle, Loader2 } from "lucide-react";
import {
  useTransferenciaItems,
  useMarcarPreparadoTrans,
  useActualizarObservacionItem,
  usePiezasDeTransferencia,
  type Transferencia,
} from "@/hooks/useTransferencias";

interface Props {
  open: boolean;
  onClose: () => void;
  transferencia: Transferencia | null;
}

/** Marcar preparado con checklist pieza por pieza. */
export default function MarcarPreparadoDialog({ open, onClose, transferencia }: Props) {
  const { data: itemsData } = useTransferenciaItems(transferencia?.id ?? null);
  const items = useMemo(() => itemsData ?? [], [itemsData]);
  const disfrazIds = useMemo(() => items.map((i) => i.disfraz_id), [items]);
  const { data: piezasData, isLoading: loadingPiezas } = usePiezasDeTransferencia(disfrazIds);
  const piezasMap = useMemo(() => piezasData ?? {}, [piezasData]);
  const prep = useMarcarPreparadoTrans();
  const updObs = useActualizarObservacionItem();

  // { itemId: { piezaId: boolean (incluida) } }
  const [check, setCheck] = useState<Record<string, Record<string, boolean>>>({});
  const [comentario, setComentario] = useState("");

  // Reset al abrir/cerrar o cambiar de transferencia
  useEffect(() => {
    if (!open) {
      setCheck({});
      setComentario("");
    }
  }, [open, transferencia?.id]);

  // Inicializa los checks cuando llegan items/piezas — solo añade entradas que faltan
  useEffect(() => {
    if (!open) return;
    setCheck((prev) => {
      let changed = false;
      const next = { ...prev };
      items.forEach((it) => {
        const piezas = piezasMap[it.disfraz_id] ?? [];
        if (!next[it.id]) {
          next[it.id] = {};
          changed = true;
        }
        piezas.forEach((p: any) => {
          if (next[it.id][p.id] === undefined) {
            next[it.id] = { ...next[it.id], [p.id]: true };
            changed = true;
          }
        });
      });
      return changed ? next : prev;
    });
  }, [open, items, piezasMap]);


  const faltantesPorItem = useMemo(() => {
    const m: Record<string, string[]> = {};
    items.forEach((it) => {
      const piezas = piezasMap[it.disfraz_id] ?? [];
      const faltan = piezas
        .filter((p: any) => check[it.id]?.[p.id] === false)
        .map((p: any) => p.nombre_pieza);
      if (faltan.length) m[it.id] = faltan;
    });
    return m;
  }, [check, items, piezasMap]);

  const totalFaltantes = Object.values(faltantesPorItem).reduce((s, a) => s + a.length, 0);

  const handleConfirm = async () => {
    if (!transferencia) return;
    // 1. Persistir observaciones por item
    for (const it of items) {
      const faltan = faltantesPorItem[it.id];
      const existentes = (it.observacion ?? "")
        .split("|")
        .map((s) => s.trim())
        .filter((s) => s && !s.startsWith("FALTA:"));
      const nuevas = faltan ? [`FALTA: ${faltan.join(", ")}`] : [];
      const final = [...existentes, ...nuevas].join(" | ") || null;
      if (final !== (it.observacion ?? null)) {
        await updObs.mutateAsync({
          itemId: it.id,
          observacion: final,
          transferenciaId: transferencia.id,
        });
      }
    }
    // 2. Marcar preparado con comentario
    await prep.mutateAsync({
      id: transferencia.id,
      comentario: comentario.trim() || (totalFaltantes > 0
        ? `Preparado con ${totalFaltantes} pieza(s) faltante(s)`
        : undefined),
    });
    onClose();
  };

  if (!transferencia) return null;

  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-3xl max-h-[90vh] overflow-hidden flex flex-col">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <PackageCheck className="h-5 w-5 text-primary" />
            Marcar preparado — <span className="font-mono">{transferencia.codigo}</span>
          </DialogTitle>
        </DialogHeader>

        <Alert>
          <AlertDescription className="text-xs">
            Verifica que <b>todas las piezas</b> estén dentro del lote antes de empacar.
            Destilda las que falten — quedarán registradas como observación para que el
            recepcionista las verifique en destino.
          </AlertDescription>
        </Alert>

        <ScrollArea className="flex-1 border rounded-md">
          <div className="divide-y">
            {loadingPiezas && (
              <p className="text-sm text-muted-foreground p-4 flex items-center gap-2">
                <Loader2 className="h-4 w-4 animate-spin" /> Cargando piezas…
              </p>
            )}
            {items.map((it) => {
              const piezas = piezasMap[it.disfraz_id] ?? [];
              const faltan = faltantesPorItem[it.id] ?? [];
              return (
                <div key={it.id} className="p-3 space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <p className="text-sm font-medium truncate">{it.disfraces?.nombre}</p>
                      <p className="font-mono text-[11px] text-muted-foreground">{it.disfraces?.sku}</p>
                    </div>
                    {faltan.length > 0 ? (
                      <Badge variant="outline" className="bg-warning/10 text-warning border-warning/30 shrink-0">
                        <AlertTriangle className="h-3 w-3 mr-1" /> {faltan.length} falta(n)
                      </Badge>
                    ) : (
                      <Badge variant="outline" className="bg-success/10 text-success border-success/30 shrink-0">
                        <CheckCircle2 className="h-3 w-3 mr-1" /> completo
                      </Badge>
                    )}
                  </div>
                  {piezas.length === 0 ? (
                    <p className="text-[11px] text-muted-foreground italic ml-1">
                      Sin piezas registradas en el inventario.
                    </p>
                  ) : (
                    <div className="grid grid-cols-2 md:grid-cols-3 gap-1.5 pl-1">
                      {piezas.map((p: any) => {
                        const incluida = check[it.id]?.[p.id] ?? true;
                        return (
                          <label
                            key={p.id}
                            className={`flex items-center gap-1.5 text-xs px-2 py-1 rounded border cursor-pointer ${
                              incluida ? "bg-success/5 border-success/20" : "bg-warning/5 border-warning/30"
                            }`}
                          >
                            <Checkbox
                              checked={incluida}
                              onCheckedChange={(v) =>
                                setCheck((prev) => ({
                                  ...prev,
                                  [it.id]: { ...prev[it.id], [p.id]: !!v },
                                }))
                              }
                            />
                            <span className={incluida ? "" : "line-through text-warning"}>
                              {p.nombre_pieza}
                            </span>
                          </label>
                        );
                      })}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </ScrollArea>

        <div>
          <Label className="text-xs">Comentario del preparador (opcional)</Label>
          <Textarea
            value={comentario}
            onChange={(e) => setComentario(e.target.value.toUpperCase())}
            placeholder="OBSERVACIONES DEL EMPAQUE…"
            className="h-16 text-sm"
            maxLength={500}
          />
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={onClose}>Cancelar</Button>
          <Button onClick={handleConfirm} disabled={prep.isPending || updObs.isPending}>
            {prep.isPending || updObs.isPending ? (
              <><Loader2 className="h-3.5 w-3.5 mr-1 animate-spin" /> Guardando…</>
            ) : (
              <>
                <CheckCircle2 className="h-3.5 w-3.5 mr-1" />
                Confirmar preparado{totalFaltantes > 0 ? ` (${totalFaltantes} falta(n))` : ""}
              </>
            )}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
