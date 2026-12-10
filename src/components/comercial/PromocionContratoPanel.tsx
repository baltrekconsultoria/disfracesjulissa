import { useEffect } from 'react';
import { useQuery } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { evaluarPromociones, calcularDescuento, MOTIVO_PROMO_LABEL, type Promocion, type UsoPrevio } from '@/lib/comercial/promociones';
import { CREACION_TRANSACCIONAL_HABILITADA, type PromocionSeleccionada } from '@/lib/comercial/contratoTransaccional';
import { money, saldo } from '@/lib/pagos';

/** Promociones del cliente en el asistente. No acumulables: una o ninguna. El servidor revalida al confirmar. */
export default function PromocionContratoPanel({ clienteId, importe, aCuenta, seleccion, onChange }: {
  clienteId: string | null; importe: number; aCuenta: number; seleccion: PromocionSeleccionada | null; onChange: (p: PromocionSeleccionada | null) => void;
}) {
  const q = useQuery({
    queryKey: ['promociones-cliente', clienteId], enabled: !!clienteId, staleTime: 30_000,
    queryFn: async () => {
      const [promos, cumple, usos] = await Promise.all([
        supabase.from('promociones').select('*').eq('activo', true),
        supabase.from('cliente_cumpleanos').select('dia,mes').eq('cliente_id', clienteId!).maybeSingle(),
        supabase.from('promocion_usos').select('promocion_id,periodo,estado').eq('cliente_id', clienteId!),
      ]);
      return { promos: (promos.data ?? []) as unknown as Promocion[], cumple: cumple.data, usos: (usos.data ?? []) as UsoPrevio[] };
    },
  });
  const evals = q.data ? evaluarPromociones(q.data.promos, { cumpleanos: q.data.cumple ?? null, categoria: null, usos: q.data.usos }, new Date()) : [];
  // Si el importe cambia, la selección previa ya no corresponde: se quita y el usuario vuelve a elegir.
  useEffect(() => { if (seleccion && seleccion.importe_original !== importe) onChange(null); }, [importe, seleccion, onChange]);
  if (!clienteId || !evals.length) return null;
  const totalFinal = seleccion ? seleccion.total : importe;
  return <div className="sm:col-span-2 rounded-md border p-3 space-y-2">
    <p className="text-sm font-medium">Promociones del cliente</p>
    {!CREACION_TRANSACCIONAL_HABILITADA && <p className="text-xs text-muted-foreground">Las promociones todavía no pueden aplicarse a contratos.</p>}
    <label className="flex items-center gap-2 text-sm"><input type="radio" checked={!seleccion} onChange={() => onChange(null)} />Sin promoción</label>
    {evals.map(e => { const m = calcularDescuento(e.promocion, importe); return <label key={e.promocion.id} className={`flex items-center gap-2 text-sm ${e.elegible ? '' : 'text-muted-foreground'}`}>
      <input type="radio" disabled={!e.elegible || !CREACION_TRANSACCIONAL_HABILITADA || importe <= 0} checked={seleccion?.id === e.promocion.id}
        onChange={() => onChange({ id: e.promocion.id, version: e.promocion.version, importe_original: m.original, descuento: m.descuento, total: m.total })} />
      {e.promocion.nombre} — {e.elegible ? `descuento ${money(m.descuento)}` : MOTIVO_PROMO_LABEL[e.motivo!]}
    </label>; })}
    <div className="grid grid-cols-2 gap-1 text-xs"><span>Importe del alquiler</span><span className="text-right">{money(importe)}</span>
      <span>Descuento</span><span className="text-right">{money(seleccion?.descuento ?? 0)}</span>
      <span className="font-semibold">Total final</span><span className="text-right font-semibold">{money(totalFinal)}</span>
      <span>Saldo pendiente</span><span className="text-right">{money(saldo(totalFinal, aCuenta > 0 ? [{ monto: aCuenta }] : []))}</span>
      <span className="col-span-2 text-muted-foreground">La garantía no recibe descuento. La elegibilidad se vuelve a comprobar al registrar.</span></div>
  </div>;
}
