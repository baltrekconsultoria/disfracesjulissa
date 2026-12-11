import { supabase } from '@/integrations/supabase/client';

/** Respuesta del servidor: solo elegibilidad, motivo e importes. Nunca la clasificación comercial. */
export type ElegibilidadPromo = {
  promocion_id: string; nombre: string; tipo: string; version: number;
  elegible: boolean; motivo: string | null; importe_original: number; descuento: number; total: number;
};

/** Normaliza la respuesta. Un error se propaga: nunca se interpreta como «sin beneficios». */
export function normalizarElegibilidad(data: unknown, error: { message?: string } | null): ElegibilidadPromo[] {
  if (error) throw new Error(error.message || 'Error al consultar promociones');
  if (!Array.isArray(data)) throw new Error('Respuesta de promociones inválida');
  return data.map((r: any) => ({
    promocion_id: String(r.promocion_id), nombre: String(r.nombre), tipo: String(r.tipo), version: Number(r.version),
    elegible: r.elegible === true, motivo: r.motivo ?? null,
    importe_original: Number(r.importe_original), descuento: Number(r.descuento), total: Number(r.total),
  }));
}

export async function consultarElegibilidad(clienteId: string, importe: number): Promise<ElegibilidadPromo[]> {
  const { data, error } = await supabase.rpc('elegibilidad_promociones_cliente', { p_cliente: clienteId, p_importe: importe });
  return normalizarElegibilidad(data, error);
}

/** No acumulables: el potencial informativo es la elegible de mayor descuento. */
export function mejorPotencial(evals: ElegibilidadPromo[]): ElegibilidadPromo | null {
  return evals.filter(e => e.elegible && e.descuento > 0).sort((a, b) => b.descuento - a.descuento)[0] ?? null;
}
