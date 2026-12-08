import { supabase } from '@/integrations/supabase/client';
import { parseCumpleanos } from './cumpleanos';

export async function consultarCumpleanos(clienteId: string) {
  const { data, error } = await supabase.from('cliente_cumpleanos').select('dia,mes,revision,actualizado_at').eq('cliente_id', clienteId).maybeSingle();
  if (error) throw error;
  return data;
}
export async function guardarCumpleanos(clienteId: string, texto: string, revision: number | null) {
  const fecha = parseCumpleanos(texto);
  if (!fecha) throw new Error('Fecha inválida; use DD/MM');
  const { data: { user }, error: authError } = await supabase.auth.getUser();
  if (authError || !user) throw authError ?? new Error('Sesión requerida');
  const cambio = { dia: fecha.dia, mes: fecha.mes, actualizado_por: user.id };
  if (revision === null) {
    const { data, error } = await supabase.from('cliente_cumpleanos').insert({ cliente_id: clienteId, ...cambio }).select('revision').single();
    if (error) throw error;
    return data;
  }
  if (!Number.isInteger(revision) || revision < 1) throw new Error('Revisión inválida');
  const { data, error } = await supabase.from('cliente_cumpleanos').update(cambio).eq('cliente_id', clienteId).eq('revision', revision).select('revision').maybeSingle();
  if (error) throw error;
  if (!data) throw new Error('Sin acceso o conflicto de revisión; vuelve a consultar');
  return data;
}
