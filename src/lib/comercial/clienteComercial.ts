import { supabase } from '@/integrations/supabase/client';
import { parseCumpleanos } from './cumpleanos';

// RLS is the authority; client-side checks are only input validation.
// Types are local until generated from an approved isolated schema.
const comercial = supabase as any;
export async function consultarCumpleanos(clienteId: string) {
  const { data, error } = await comercial.from('cliente_cumpleanos').select('dia,mes,actualizado_at').eq('cliente_id', clienteId).maybeSingle();
  if (error) throw error;
  return data as { dia: number; mes: number; actualizado_at: string } | null;
}
export async function guardarCumpleanos(clienteId: string, texto: string) {
  const fecha = parseCumpleanos(texto);
  if (!fecha) throw new Error('Fecha inválida; use DD/MM');
  const { data: { user }, error: authError } = await supabase.auth.getUser();
  if (authError || !user) throw authError ?? new Error('Sesión requerida');
  const { error } = await comercial.from('cliente_cumpleanos').upsert({ cliente_id: clienteId, dia: fecha.dia, mes: fecha.mes, actualizado_por: user.id });
  if (error) throw error;
}
