import { useState, useEffect } from "react";
import { Popover, PopoverTrigger, PopoverContent } from "@/components/ui/popover";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ListChecks, CheckCircle2, AlertTriangle, Loader2 } from "lucide-react";
import { usePiezas } from "@/hooks/useDisfraces";
import {
  useActualizarObservacionItem,
  useMarcarObservadoPorDiscrepancia,
} from "@/hooks/useTransferencias";
import { setSnapshotDestino } from "@/lib/transferencias";

interface Props {
  itemId: string;
  disfrazId: string;
  transferenciaId: string;
  observacion: string | null;
  /** Se dispara cuando la recepción detecta daño/pieza faltante (R-T04). */
  onDiscrepancia?: () => void;
}

/** Popover de verificación de piezas al recepcionar. */
export default function VerificarPiezasPopover({
  itemId,
  disfrazId,
  transferenciaId,
  observacion,
  onDiscrepancia,
}: Props) {
  const [open, setOpen] = useState(false);
  const { data: piezas, isLoading } = usePiezas(open ? disfrazId : null);
  const upd = useActualizarObservacionItem();
  const observar = useMarcarObservadoPorDiscrepancia();


  // estado local por pieza: 'ok' | 'falla' | null (no marcada todavía)
  const [estado, setEstado] = useState<Record<string, "ok" | "falla">>({});
  const [notas, setNotas] = useState<Record<string, string>>({});

  const obsParts = (observacion ?? "")
    .split("|")
    .map((s) => s.trim())
    .filter(Boolean);
  const faltaParts = obsParts.filter((o) => o.startsWith("FALTA:"));
  const recepParts = obsParts.filter((o) => o.startsWith("RECEP:"));

  useEffect(() => {
    if (!open) return;
    // Pre-cargar de RECEP existente
    const init: Record<string, "ok" | "falla"> = {};
    const initNotas: Record<string, string> = {};
    piezas?.forEach((p) => {
      const found = recepParts.find((r) =>
        r.toUpperCase().includes(p.nombre_pieza.toUpperCase())
      );
      if (found) {
        initNotas[p.id] = found.replace(/^RECEP:\s*/i, "");
      }
    });
    setEstado(init);
    setNotas(initNotas);
  }, [open, piezas]);

  const hasFlagged =
    Object.values(estado).some((v) => v === "falla") || recepParts.length > 0;
  const verifiedCount = Object.values(estado).filter((v) => v === "ok").length;

  const save = async () => {
    const fallas = Object.entries(estado)
      .filter(([, v]) => v === "falla")
      .map(([pid]) => {
        const p = piezas?.find((x) => x.id === pid);
        const nota = notas[pid]?.trim();
        return `RECEP: ${p?.nombre_pieza ?? ""}${nota ? ` (${nota})` : ""}`;
      });

    // R-T10: solo se sustituye el snapshot de DESTINO; el de origen se conserva.
    const final = setSnapshotDestino(observacion, fallas);

    await upd.mutateAsync({ itemId, observacion: final, transferenciaId });

    // R-T04: llegó con daño/pieza faltante => recibido pero NO disponible.
    if (fallas.length > 0) {
      await observar.mutateAsync({ disfrazId, transferenciaId });
      onDiscrepancia?.();
    }
    setOpen(false);
  };


  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button
          type="button"
          variant="outline"
          size="sm"
          className={`h-7 text-xs ${hasFlagged ? "border-warning text-warning" : ""}`}
        >
          <ListChecks className="h-3 w-3 mr-1" />
          Piezas
          {hasFlagged && (
            <AlertTriangle className="h-3 w-3 ml-1" />
          )}
        </Button>
      </PopoverTrigger>
      <PopoverContent className="w-96 z-50 bg-popover" align="end">
        <p className="text-sm font-semibold mb-2 flex items-center gap-2">
          Verificación de piezas
          {piezas && (
            <Badge variant="outline" className="text-[10px]">
              {verifiedCount}/{piezas.length} OK
            </Badge>
          )}
        </p>

        {faltaParts.length > 0 && (
          <div className="mb-2 p-2 rounded bg-warning/10 border border-warning/30 text-[11px]">
            <p className="font-semibold text-warning flex items-center gap-1">
              <AlertTriangle className="h-3 w-3" /> Reportado en origen
            </p>
            {faltaParts.map((f, i) => (
              <p key={i} className="text-warning">{f}</p>
            ))}
          </div>
        )}

        {isLoading && (
          <p className="text-xs text-muted-foreground flex items-center gap-1">
            <Loader2 className="h-3 w-3 animate-spin" /> Cargando…
          </p>
        )}

        {!isLoading && piezas?.length === 0 && (
          <p className="text-xs text-muted-foreground italic">
            Este disfraz no tiene piezas registradas.
          </p>
        )}

        <div className="space-y-1.5 max-h-72 overflow-auto">
          {piezas?.map((p) => {
            const st = estado[p.id];
            return (
              <div key={p.id} className="border rounded p-1.5">
                <div className="flex items-center justify-between gap-1.5">
                  <span className="text-xs font-medium truncate">{p.nombre_pieza}</span>
                  <div className="flex gap-1 shrink-0">
                    <Button
                      type="button"
                      size="sm"
                      variant={st === "ok" ? "default" : "outline"}
                      className={`h-6 px-1.5 text-[10px] ${st === "ok" ? "bg-success hover:bg-success/90 text-success-foreground" : ""}`}
                      onClick={() => setEstado((s) => ({ ...s, [p.id]: "ok" }))}
                    >
                      <CheckCircle2 className="h-3 w-3" />
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      variant={st === "falla" ? "default" : "outline"}
                      className={`h-6 px-1.5 text-[10px] ${st === "falla" ? "bg-warning hover:bg-warning/90 text-warning-foreground" : ""}`}
                      onClick={() => setEstado((s) => ({ ...s, [p.id]: "falla" }))}
                    >
                      <AlertTriangle className="h-3 w-3" />
                    </Button>
                  </div>
                </div>
                {st === "falla" && (
                  <Input
                    placeholder="OBSERVACIÓN (OPCIONAL)…"
                    value={notas[p.id] ?? ""}
                    onChange={(e) =>
                      setNotas((n) => ({ ...n, [p.id]: e.target.value.toUpperCase() }))
                    }
                    className="h-6 text-[11px] mt-1"
                  />
                )}
              </div>
            );
          })}
        </div>

        <div className="flex justify-end gap-2 mt-3 pt-2 border-t">
          <Button variant="outline" size="sm" onClick={() => setOpen(false)}>
            Cancelar
          </Button>
          <Button size="sm" onClick={save} disabled={upd.isPending}>
            {upd.isPending ? <Loader2 className="h-3 w-3 animate-spin" /> : "Guardar"}
          </Button>
        </div>
      </PopoverContent>
    </Popover>
  );
}
