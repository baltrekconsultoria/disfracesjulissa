import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter, DialogDescription } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { AlertTriangle, Ban, Truck } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useCancelarContrato, type Alquiler } from "@/hooks/useAlquileres";
import {
  evaluarCancelacion,
  contarTrasladosACancelar,
  motivoValido,
  MOTIVO_MIN_LEN,
} from "@/lib/cancelacion";

interface Props {
  alquiler: Alquiler | null;
  open: boolean;
  onClose: () => void;
  onCancelado?: () => void;
}

export default function CancelarAlquilerDialog({ alquiler, open, onClose, onCancelado }: Props) {
  const [motivo, setMotivo] = useState("");
  const cancelar = useCancelarContrato();
  const numero = alquiler?.numero_contrato ?? null;

  useEffect(() => {
    if (open) setMotivo("");
  }, [open, numero]);

  const { data: hermanos = [], isLoading } = useQuery({
    queryKey: ["contrato-cancelable", numero],
    enabled: open && !!numero,
    staleTime: 0,
    refetchOnMount: "always",
    queryFn: async () => {
      const { data, error } = await supabase
        .from("alquileres")
        .select(
          "id, estado, firma_recibi, a_cuenta, disfraces(sku, nombre, talla), traslados!traslados_alquiler_id_fkey(estado)"
        )
        .eq("numero_contrato", numero!);
      if (error) throw error;
      return (data ?? []) as any[];
    },
  });

  const check = isLoading ? { puede: false } : evaluarCancelacion(hermanos as any);
  const trasladosACancelar = contarTrasladosACancelar(hermanos as any);
  const aCuenta = Number(alquiler?.a_cuenta ?? 0);
  const puedeConfirmar = check.puede && motivoValido(motivo) && !cancelar.isPending;

  const handleConfirm = async () => {
    if (!numero || !puedeConfirmar) return;
    await cancelar.mutateAsync({
      numero_contrato: numero,
      motivo: motivo.trim().toUpperCase(),
      alquilerId: alquiler?.id ?? null,
    });
    onCancelado?.();
    onClose();
  };

  return (
    <Dialog open={open} onOpenChange={(v) => !v && onClose()}>
      <DialogContent className="max-w-lg max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Ban className="h-5 w-5 text-destructive" />
            Cancelar alquiler {numero ? `N° ${numero}` : ""}
          </DialogTitle>
          <DialogDescription>
            Se cancela TODO el pedido del contrato. Se conservan cliente, montos, firma ACEPTADO,
            PDF e historial; los disfraces quedan disponibles para volver a alquilarse.
          </DialogDescription>
        </DialogHeader>

        {isLoading ? (
          <p className="text-sm text-muted-foreground py-6 text-center">Verificando el contrato…</p>
        ) : (
          <div className="space-y-4 text-sm">
            <div className="rounded-md border p-3 space-y-1">
              <p><b>Cliente:</b> {alquiler?.contratos?.cliente_nombre_snapshot ?? "—"}</p>
              <p>
                <b>Disfraces afectados:</b> {hermanos.length}
              </p>
              <ul className="mt-1 space-y-0.5 text-xs">
                {hermanos.map((h: any) => (
                  <li key={h.id} className="flex gap-2">
                    <span className="font-mono">{h.disfraces?.sku}</span>
                    <span className="truncate">
                      {h.disfraces?.nombre}
                      {h.disfraces?.talla ? ` · T ${h.disfraces.talla}` : ""}
                    </span>
                    <span className="text-muted-foreground">({h.estado})</span>
                  </li>
                ))}
              </ul>
            </div>

            {!check.puede && check.mensaje && (
              <div className="rounded-md border border-destructive/40 bg-destructive/10 p-3 text-xs text-destructive flex items-start gap-2">
                <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />
                <span>{check.mensaje}</span>
              </div>
            )}

            {check.puede && trasladosACancelar > 0 && (
              <div className="rounded-md border border-warning/40 bg-warning/10 p-3 text-xs text-warning flex items-start gap-2">
                <Truck className="h-4 w-4 shrink-0 mt-0.5" />
                <span>
                  {trasladosACancelar} traslado(s) interno(s) sin movimiento físico se cancelarán junto con el contrato.
                </span>
              </div>
            )}

            {check.puede && aCuenta > 0 && (
              <div className="rounded-md border border-warning/40 bg-warning/10 p-3 text-xs text-warning flex items-start gap-2">
                <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />
                <span>
                  El contrato registra un adelanto de S/ {aCuenta.toFixed(2)}. La cancelación NO modifica
                  montos ni devuelve dinero: la decisión sobre el adelanto se gestiona fuera del sistema.
                </span>
              </div>
            )}

            <div className="space-y-1.5">
              <Label htmlFor="motivo-cancelacion">Motivo de la cancelación *</Label>
              <Textarea
                id="motivo-cancelacion"
                value={motivo}
                onChange={(e) => setMotivo(e.target.value)}
                placeholder="Ej. EL CLIENTE CANCELÓ SU EVENTO"
                rows={3}
                disabled={!check.puede}
              />
              <p className="text-[11px] text-muted-foreground">
                Obligatorio (mínimo {MOTIVO_MIN_LEN} caracteres). Queda registrado en el contrato y en la auditoría.
              </p>
            </div>
          </div>
        )}

        <DialogFooter className="gap-2">
          <Button variant="ghost" onClick={onClose}>Cerrar</Button>
          <Button variant="destructive" disabled={!puedeConfirmar} onClick={handleConfirm}>
            <Ban className="h-4 w-4 mr-2" />
            {cancelar.isPending ? "Cancelando…" : "Confirmar cancelación"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
