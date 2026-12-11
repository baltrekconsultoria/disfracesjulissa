import { useEffect, useState } from 'react';
import { simularMontos } from '@/lib/comercial/simulacionPromocion';
import { useQuery } from '@tanstack/react-query';
import { MOTIVO_PROMO_LABEL } from '@/lib/comercial/promociones';
import { CREACION_TRANSACCIONAL_HABILITADA, type PromocionSeleccionada } from '@/lib/comercial/contratoTransaccional';
import { consultarElegibilidad, mejorPotencial } from '@/lib/comercial/elegibilidadAsistente';
import { money, saldo } from '@/lib/pagos';

/**
 * Promociones del cliente en el asistente. La elegibilidad la calcula el servidor con las mismas
 * reglas del registro transaccional (sin exponer la clasificación). No acumulables: una o ninguna.
 */
export default function PromocionContratoPanel({ clienteId, importe, aCuenta, seleccion, onChange }: {
  clienteId: string | null; importe: number; aCuenta: number; seleccion: PromocionSeleccionada | null; onChange: (p: PromocionSeleccionada | null) => void;
}) {
  const q = useQuery({
    queryKey: ['promociones-elegibilidad', clienteId, importe], enabled: !!clienteId, staleTime: 30_000, retry: 1,
    queryFn: () => consultarElegibilidad(clienteId!, importe),
  });
  // Simulación local (QA): nunca llama a onChange, así que no se guarda ni consume beneficio.
  const [simId, setSimId] = useState<string | null>(null);
  useEffect(() => { setSimId(null); }, [clienteId, importe]);
  useEffect(() => { if (seleccion && seleccion.importe_original !== importe) onChange(null); }, [importe, seleccion, onChange]);
  if (!clienteId) return null;
  if (q.isLoading) return <div className="sm:col-span-2 rounded-md border p-3 text-xs text-muted-foreground">Consultando promociones del cliente…</div>;
  if (q.isError) return <div className="sm:col-span-2 rounded-md border border-destructive/50 bg-destructive/5 p-3 text-xs space-y-1">
    <p className="font-medium text-destructive">No se pudo comprobar las promociones del cliente.</p>
    <p>Esto no significa que el cliente no tenga cumpleaños ni beneficios. El contrato se registra sin descuento.</p>
    <button type="button" className="underline" onClick={() => q.refetch()}>Reintentar</button>
  </div>;
  const evals = q.data ?? [];
  if (!evals.length) return null;
  const totalFinal = seleccion ? seleccion.total : importe;
  const potencial = !CREACION_TRANSACCIONAL_HABILITADA ? mejorPotencial(evals) : null;
  const simulando = !CREACION_TRANSACCIONAL_HABILITADA;
  const simEval = evals.find(e => e.promocion_id === simId) ?? null;
  const sim = simularMontos(importe, aCuenta, simEval);
  return <div className="sm:col-span-2 rounded-md border p-3 space-y-2">
    <p className="text-sm font-medium">Promociones del cliente</p>
    {!CREACION_TRANSACCIONAL_HABILITADA && <p className="text-xs text-muted-foreground">Las promociones todavía no pueden aplicarse a contratos. El descuento mostrado es solo informativo.</p>}
    <label className="flex items-center gap-2 text-sm"><input type="radio" name="promo-contrato" checked={simulando ? !simId : !seleccion} onChange={() => simulando ? setSimId(null) : onChange(null)} />Sin promoción</label>
    {evals.map(e => <label key={e.promocion_id} className={`flex items-center gap-2 text-sm ${e.elegible ? '' : 'text-muted-foreground'}`}>
      <input type="radio" name="promo-contrato" disabled={!e.elegible || importe <= 0} checked={simulando ? simId === e.promocion_id : seleccion?.id === e.promocion_id}
        onChange={() => simulando ? setSimId(e.promocion_id) : onChange({ id: e.promocion_id, version: e.version, importe_original: e.importe_original, descuento: e.descuento, total: e.total })} />
      {e.nombre} — {e.elegible ? `${CREACION_TRANSACCIONAL_HABILITADA ? 'descuento' : 'descuento potencial'} ${money(e.descuento)}` : (MOTIVO_PROMO_LABEL[e.motivo ?? ''] ?? e.motivo)}
    </label>)}
    {simulando && <div className="rounded border-2 border-dashed border-amber-500 bg-amber-50 p-2 text-xs grid grid-cols-2 gap-1" data-testid="simulacion-promocion">
      <span className="col-span-2 font-semibold text-amber-800">SIMULACIÓN — no se guarda en el contrato</span>
      <span>Descuento simulado</span><span className="text-right">− {money(sim.descuento)}</span>
      <span className="font-semibold">Total simulado</span><span className="text-right font-semibold">{money(sim.total)}</span>
      <span>Saldo simulado</span><span className="text-right">{money(sim.saldo)}</span>
    </div>}
    {potencial && !simulando && <div className="rounded border border-dashed p-2 text-xs grid grid-cols-2 gap-1">
      <span className="col-span-2 font-medium">Descuento potencial (no aplicado)</span>
      <span>{potencial.nombre}</span><span className="text-right">− {money(potencial.descuento)}</span>
      <span>Total si se aplicara</span><span className="text-right">{money(potencial.total)}</span>
    </div>}
    <div className="grid grid-cols-2 gap-1 text-xs"><span>Importe del alquiler</span><span className="text-right">{money(importe)}</span>
      <span>Descuento aplicado</span><span className="text-right">{money(seleccion?.descuento ?? 0)}</span>
      <span className="font-semibold">{simulando ? 'Total del contrato (real, se guarda)' : 'Total del contrato'}</span><span className="text-right font-semibold">{money(totalFinal)}</span>
      <span>Saldo pendiente</span><span className="text-right">{money(saldo(totalFinal, aCuenta > 0 ? [{ monto: aCuenta }] : []))}</span>
      <span className="col-span-2 text-muted-foreground">La garantía no recibe descuento. La elegibilidad se vuelve a comprobar al registrar.</span></div>
  </div>;
}
