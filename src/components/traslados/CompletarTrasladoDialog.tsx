import { useState, useMemo, useEffect } from "react";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { useUbicaciones } from "@/hooks/useUbicaciones";
import { useRecepcionarTraslado, type Traslado } from "@/hooks/useTraslados";

interface Props {
  open: boolean;
  onClose: () => void;
  traslado: Traslado | null;
}

export default function CompletarTrasladoDialog({ open, onClose, traslado }: Props) {
  const { data: ubicaciones = [] } = useUbicaciones();
  const recepcionar = useRecepcionarTraslado();
  const [ubicacionId, setUbicacionId] = useState<string>("");
  const [comentario, setComentario] = useState("");

  // Ubicación TEMPORAL del almacén destino (sugerida por defecto)
  const temporalDestino = useMemo(() => {
    if (!traslado) return null;
    return ubicaciones.find(
      (u) => u.parent_id === traslado.almacen_destino_id && u.nombre === "TEMPORAL"
    ) ?? null;
  }, [ubicaciones, traslado]);

  // Leaf nodes bajo almacén destino — excluyendo "EN TRÁNSITO" (sistema)
  const leafOptions = useMemo(() => {
    if (!traslado) return [];
    const byParent = new Map<string | null, typeof ubicaciones>();
    ubicaciones.forEach((u) => {
      const arr = byParent.get(u.parent_id) ?? [];
      arr.push(u);
      byParent.set(u.parent_id, arr);
    });
    const result: { id: string; path: string; isTemporal: boolean }[] = [];
    const walk = (id: string) => {
      const node = ubicaciones.find((x) => x.id === id);
      if (!node) return;
      if ((node as any).es_sistema) return; // ignorar EN TRÁNSITO
      const children = (byParent.get(id) ?? []).filter((c) => !(c as any).es_sistema);
      if (children.length === 0) {
        if (node.tipo !== "almacen") {
          result.push({ id: node.id, path: node.path, isTemporal: node.nombre === "TEMPORAL" });
        }
      } else {
        children.forEach((c) => walk(c.id));
      }
    };
    walk(traslado.almacen_destino_id);
    return result.sort((a, b) => {
      if (a.isTemporal && !b.isTemporal) return -1;
      if (!a.isTemporal && b.isTemporal) return 1;
      return a.path.localeCompare(b.path);
    });
  }, [ubicaciones, traslado]);

  // Pre-seleccionar TEMPORAL al abrir el diálogo
  useEffect(() => {
    if (open && temporalDestino && !ubicacionId) {
      setUbicacionId(temporalDestino.id);
    }
    if (!open) {
      setUbicacionId("");
      setComentario("");
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, temporalDestino?.id]);

  if (!traslado) return null;

  const handleSubmit = async () => {
    if (!ubicacionId) return;
    await recepcionar.mutateAsync({
      id: traslado.id,
      ubicacion_destino_final_id: ubicacionId,
      comentario: comentario.trim() || undefined,
    });
    setUbicacionId("");
    setComentario("");
    onClose();
  };

  return (
    <Dialog open={open} onOpenChange={onClose}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Recepcionar traslado</DialogTitle>
        </DialogHeader>
        <div className="space-y-3">
          <div className="text-sm rounded-md border p-3 bg-muted/30">
            <p><b>{traslado.disfraces?.sku}</b> — {traslado.disfraces?.nombre}</p>
            <p className="text-muted-foreground text-xs">
              {traslado.almacen_origen?.nombre} → {traslado.almacen_destino?.nombre}
            </p>
          </div>
          <Alert>
            <AlertDescription className="text-xs">
              Sugerimos la <b>ubicación TEMPORAL</b> del almacén destino. Puedes moverlo a su
              ubicación definitiva más adelante desde Inventario.
            </AlertDescription>
          </Alert>
          {temporalDestino && (
            <Button
              type="button"
              variant="secondary"
              size="sm"
              className="w-full"
              onClick={() => setUbicacionId(temporalDestino.id)}
            >
              ⭐ Usar TEMPORAL ({traslado.almacen_destino?.nombre})
            </Button>
          )}
          <div>
            <Label>Ubicación final *</Label>
            <Select value={ubicacionId} onValueChange={setUbicacionId}>
              <SelectTrigger><SelectValue placeholder="Selecciona ubicación…" /></SelectTrigger>
              <SelectContent className="max-h-72">
                {leafOptions.map((o) => (
                  <SelectItem key={o.id} value={o.id}>
                    {o.isTemporal ? `⭐ ${o.path} (sugerida)` : o.path}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div>
            <Label>Comentario del recepcionista (opcional)</Label>
            <Textarea
              value={comentario}
              onChange={(e) => setComentario(e.target.value.toUpperCase())}
              placeholder="OBSERVACIONES AL RECIBIR…"
              className="text-sm h-20"
              maxLength={500}
            />
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>Cancelar</Button>
          <Button onClick={handleSubmit} disabled={!ubicacionId || recepcionar.isPending}>
            {recepcionar.isPending ? "Procesando…" : "Confirmar recepción"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
