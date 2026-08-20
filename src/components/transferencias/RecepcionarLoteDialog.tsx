import { useMemo, useState, useRef, useEffect } from "react";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Badge } from "@/components/ui/badge";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Progress } from "@/components/ui/progress";
import { CheckCircle2, ScanLine, AlertCircle, Loader2 } from "lucide-react";
import CameraScanButton from "@/components/scanner/CameraScanButton";
import { extractDisfrazIdFromScan } from "@/hooks/useScannerInput";
import { useUbicaciones } from "@/hooks/useUbicaciones";
import {
  useTransferenciaItems,
  useAsignarUbicacionItem,
  useFinalizarRecepcion,
  type Transferencia,
} from "@/hooks/useTransferencias";
import {
  resumenRecepcion,
  resolverEscaneo,
  itemConDiscrepancia,
} from "@/lib/transferencias";
import VerificarPiezasPopover from "./VerificarPiezasPopover";
import { toast } from "sonner";


interface Props {
  open: boolean;
  onClose: () => void;
  transferencia: Transferencia | null;
}

export default function RecepcionarLoteDialog({ open, onClose, transferencia }: Props) {
  const { data: items = [] } = useTransferenciaItems(transferencia?.id ?? null);
  const { data: ubicaciones = [] } = useUbicaciones();
  const asignar = useAsignarUbicacionItem();
  const finalizar = useFinalizarRecepcion();
  const [scanInput, setScanInput] = useState("");
  const [comentario, setComentario] = useState("");
  const [activeItemId, setActiveItemId] = useState<string | null>(null);
  const scanRef = useRef<HTMLInputElement>(null);

  // Leaf options under almacén destino (excluding EN TRÁNSITO)
  const leafOpts = useMemo(() => {
    if (!transferencia) return [];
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
      if ((node as any).es_sistema) return;
      const children = (byParent.get(id) ?? []).filter((c) => !(c as any).es_sistema);
      if (children.length === 0) {
        if (node.tipo !== "almacen") {
          result.push({
            id: node.id,
            path: node.path,
            isTemporal: node.nombre === "TEMPORAL",
          });
        }
      } else {
        children.forEach((c) => walk(c.id));
      }
    };
    walk(transferencia.almacen_destino_id);
    return result.sort((a, b) => {
      if (a.isTemporal && !b.isTemporal) return -1;
      if (!a.isTemporal && b.isTemporal) return 1;
      return a.path.localeCompare(b.path);
    });
  }, [ubicaciones, transferencia]);

  const temporalId = useMemo(
    () => leafOpts.find((o) => o.isTemporal)?.id ?? null,
    [leafOpts]
  );

  const pendientes = items.filter((i) => !i.ubicacion_destino_final_id);
  const recepcionados = items.filter((i) => i.ubicacion_destino_final_id);
  const resumen = resumenRecepcion(items);
  const progress = resumen.porcentaje;

  const resolveScan = async (raw: string) => {
    const id = extractDisfrazIdFromScan(raw);
    const res = resolverEscaneo(
      items.map((it) => ({
        id: it.id,
        disfraz_id: it.disfraz_id,
        sku: it.disfraces?.sku ?? null,
        ubicacion_destino_final_id: it.ubicacion_destino_final_id,
        observacion: it.observacion,
      })),
      id,
      raw
    );
    // R-T09: un SKU no previsto NUNCA se agrega automáticamente.
    if (res.tipo === "no_pertenece") {
      toast.error("Este disfraz no pertenece a esta transferencia — no se agregó");
      return;
    }
    const match = items.find((it) => it.id === res.itemId)!;
    if (res.tipo === "ya_recibido") {
      toast.info(`${match.disfraces?.sku} ya recepcionado`);
      return;
    }

    setActiveItemId(match.id);
    setScanInput("");
    setTimeout(() => scanRef.current?.focus(), 100);
  };

  const aplicarTemporalATodos = async () => {
    if (!temporalId) {
      toast.error("No existe ubicación TEMPORAL en el destino");
      return;
    }
    if (!transferencia) return;
    for (const it of pendientes) {
      await asignar.mutateAsync({
        itemId: it.id,
        ubicacionId: temporalId,
        transferenciaId: transferencia.id,
      });
    }
    toast.success(`${pendientes.length} disfraces asignados a TEMPORAL`);
  };

  useEffect(() => {
    if (!open) {
      setComentario("");
      setActiveItemId(null);
      setScanInput("");
    }
  }, [open]);

  if (!transferencia) return null;

  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-3xl max-h-[90vh] overflow-hidden flex flex-col">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <CheckCircle2 className="h-5 w-5 text-success" />
            Recepcionar lote — <span className="font-mono">{transferencia.codigo}</span>
          </DialogTitle>
        </DialogHeader>

        <div className="space-y-2">
          <div className="flex items-center justify-between text-sm">
            <span>
              <b>{recepcionados.length}</b> de <b>{items.length}</b> recepcionados
            </span>
            <Badge variant="outline">
              Destino: {transferencia.almacen_destino?.nombre}
            </Badge>
          </div>
          <Progress value={progress} />
        </div>

        <div className="flex gap-2 items-end">
          <div className="flex-1">
            <Label className="text-xs">Escanear disfraz a recepcionar</Label>
            <Input
              ref={scanRef}
              autoFocus
              value={scanInput}
              onChange={(e) => setScanInput(e.target.value)}
              placeholder="Escanea QR o SKU…"
              onKeyDown={(e) => {
                if ((e.key === "Enter" || e.key === "Tab") && scanInput.trim()) {
                  e.preventDefault();
                  resolveScan(scanInput.trim());
                }
              }}
            />
          </div>
          <CameraScanButton onScan={(raw) => resolveScan(raw)} />
          {temporalId && pendientes.length > 0 && (
            <Button variant="outline" size="sm" onClick={aplicarTemporalATodos}>
              Aplicar TEMPORAL a todos
            </Button>
          )}
        </div>

        <div className="flex-1 overflow-auto border rounded-md">
          <table className="w-full text-sm">
            <thead className="bg-muted/50 sticky top-0">
              <tr>
                <th className="text-left p-2">SKU</th>
                <th className="text-left p-2">Nombre</th>
                <th className="text-left p-2">Piezas</th>
                <th className="text-left p-2">Ubicación final</th>
                <th className="w-10 p-2"></th>
              </tr>
            </thead>
            <tbody>
              {items.map((it) => {
                const isRec = !!it.ubicacion_destino_final_id;
                const isActive = activeItemId === it.id;
                const disc = itemConDiscrepancia(it as any);
                return (
                  <tr
                    key={it.id}
                    className={`border-t ${isActive ? "bg-primary/10" : disc ? "bg-warning/5" : isRec ? "bg-success/5" : ""}`}
                  >
                    <td className="p-2 font-mono text-xs">{it.disfraces?.sku}</td>
                    <td className="p-2">{it.disfraces?.nombre}</td>
                    <td className="p-2">
                      <VerificarPiezasPopover
                        itemId={it.id}
                        disfrazId={it.disfraz_id}
                        transferenciaId={transferencia.id}
                        observacion={it.observacion}
                      />
                    </td>

                    <td className="p-2">
                      <Select
                        value={it.ubicacion_destino_final_id ?? ""}
                        onValueChange={(v) =>
                          asignar.mutate({
                            itemId: it.id,
                            ubicacionId: v,
                            transferenciaId: transferencia.id,
                          })
                        }
                      >
                        <SelectTrigger className="h-8 text-xs">
                          <SelectValue placeholder="— pendiente —" />
                        </SelectTrigger>
                        <SelectContent className="max-h-72">
                          {leafOpts.map((o) => (
                            <SelectItem key={o.id} value={o.id}>
                              {o.isTemporal ? `⭐ ${o.path}` : o.path}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </td>
                    <td className="p-2">
                      {isRec ? (
                        <CheckCircle2 className="h-4 w-4 text-success" />
                      ) : (
                        <AlertCircle className="h-4 w-4 text-warning" />
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        <div>
          <Label className="text-xs">Comentario del recepcionista (opcional)</Label>
          <Textarea
            value={comentario}
            onChange={(e) => setComentario(e.target.value.toUpperCase())}
            placeholder="OBSERVACIONES AL RECIBIR…"
            className="h-16 text-sm"
            maxLength={500}
          />
        </div>

        {/* R-T07: la recepción parcial permanece abierta; el cierre con
            discrepancia es una decisión explícita y trazable del responsable. */}
        {resumen.parcial && (
          <Alert>
            <AlertDescription className="text-xs">
              Recepción parcial: <b>{resumen.recibidos}</b> de <b>{resumen.total}</b> unidades.
              Las <b>{resumen.pendientes}</b> restantes quedan identificadas como pendientes y la
              transferencia sigue abierta hasta resolverlas o cerrar con discrepancia.
            </AlertDescription>
          </Alert>
        )}

        <DialogFooter className="gap-2">
          <Button variant="outline" onClick={onClose}>Cerrar</Button>
          {pendientes.length > 0 && recepcionados.length > 0 && (
            <Button
              variant="outline"
              className="border-warning text-warning hover:bg-warning/10"
              // Motivo OBLIGATORIO: el cierre con discrepancia es una decisión trazable.
              disabled={finalizar.isPending || comentario.trim().length < 5}
              title={
                comentario.trim().length < 5
                  ? "Escribe el motivo en el comentario del recepcionista para poder cerrar con discrepancia"
                  : undefined
              }
              onClick={async () => {
                if (
                  !window.confirm(
                    `Vas a cerrar ${transferencia.codigo} faltando ${pendientes.length} unidad(es). Esas unidades NO se marcan como recibidas: quedan registradas como faltantes. ¿Continuar?`
                  )
                )
                  return;
                await finalizar.mutateAsync({
                  id: transferencia.id,
                  comentario: comentario.trim(),
                  conDiscrepancia: true,
                  pendientes: pendientes.length,
                });
                onClose();
              }}
            >
              <AlertCircle className="h-3.5 w-3.5 mr-1" />
              Cerrar con discrepancia ({pendientes.length} faltan)
            </Button>
          )}

          <Button
            disabled={pendientes.length > 0 || finalizar.isPending}
            onClick={async () => {
              await finalizar.mutateAsync({
                id: transferencia.id,
                comentario: comentario.trim() || undefined,
              });
              onClose();
            }}
          >
            {finalizar.isPending ? (
              <><Loader2 className="h-3.5 w-3.5 mr-1 animate-spin" /> Finalizando…</>
            ) : (
              `Finalizar recepción (${recepcionados.length}/${items.length})`
            )}
          </Button>
        </DialogFooter>

      </DialogContent>
    </Dialog>
  );
}
