import { supabase } from '@/integrations/supabase/client';
import { parseCumpleanos } from './cumpleanos';

export async function consultarCumpleanos(clienteId: string) {
  const { data, error } = await supabase.from('cliente_cumpleanos').select('dia,mes,revision,actualizado_at,origen').eq('cliente_id', clienteId).maybeSingle();
  if (error) throw error;
  return data;
}
export async function guardarCumpleanos(clienteId: string, texto: string, revision: number | null) {
  const fecha = parseCumpleanos(texto);
  if (!fecha) throw new Error('Fecha inválida; use DD/MM');
  const { data: { user }, error: authError } = await supabase.auth.getUser();
  if (authError || !user) throw authError ?? new Error('Sesión requerida');
  if (revision !== null && (!Number.isInteger(revision) || revision < 1)) throw new Error('Revisión inválida');
  const { data, error } = await supabase.rpc('guardar_cumpleanos_revision', { p_cliente: clienteId, p_dia: fecha.dia, p_mes: fecha.mes, p_revision: revision });
  if (error) throw error;
  if (!data || typeof data !== 'object' || Array.isArray(data) || data.ok !== true || typeof data.revision !== 'number') throw new Error('Sin acceso o conflicto de revisión; vuelve a consultar');
  return { revision: data.revision };
}
