import { supabase } from '@/integrations/supabase/client';

export const CATEGORIAS = ['vip', 'frecuente', 'regular', 'nuevo', 'ocasional', 'inactivo', 'sin_operaciones', 'pendiente_revision', 'excluido'] as const;
export type Categoria = typeof CATEGORIAS[number] | 'archivado';
export type AccionMarca = 'excluir' | 'revertir_exclusion' | 'confirmar_volumen' | 'revertir_volumen';

export type Clasificacion = {
  cliente_id: string; categoria: Categoria; contratos_total: number; contratos_12m: number;
  ultima_operacion: string | null; motivos_revision: string[]; alertas: string[]; volumen_confirmado: boolean;
};

export const CATEGORIA_LABEL: Record<Categoria, string> = {
  vip: 'VIP', frecuente: 'Frecuente', regular: 'Regular', nuevo: 'Nuevo', ocasional: 'Ocasional', inactivo: 'Inactivo',
  sin_operaciones: 'Sin operaciones', pendiente_revision: 'Pendiente de revisión', excluido: 'Excluido', archivado: 'Archivado',
};
export const MOTIVO_LABEL: Record<string, string> = {
  documento_duplicado: 'Documento repetido en otro cliente activo',
  identidad_inconsistente: 'Contrato con líneas de otro cliente',
  volumen_atipico: 'Volumen atípico (50 o más contratos)',
};
export const ALERTA_LABEL: Record<string, string> = {
  documento_duplicado: 'Documento duplicado', telefono_compartido: 'Teléfono compartido',
  datos_incompletos: 'Datos incompletos', importe_inconsistente: 'Importes inconsistentes',
};

/** Explicación en lenguaje simple de por qué el cliente tiene su categoría. */
export function explicarCategoria(c: Pick<Clasificacion, 'categoria' | 'contratos_total' | 'contratos_12m' | 'motivos_revision'>): string {
  const n = c.contratos_12m;
  const plural = (x: number) => `${x} contrato${x === 1 ? '' : 's'} válido${x === 1 ? '' : 's'}`;
  switch (c.categoria) {
    case 'excluido': return 'Un administrador lo excluyó de la clasificación.';
    case 'pendiente_revision': return `Requiere revisión: ${c.motivos_revision.map(m => MOTIVO_LABEL[m] ?? m).join('; ').toLowerCase()}.`;
    case 'sin_operaciones': return 'Nunca registró un contrato válido.';
    case 'inactivo': return `Tiene ${plural(c.contratos_total)} en su historial, pero ninguno en los últimos 12 meses.`;
    case 'vip': return `${plural(n)} en los últimos 12 meses (5 o más).`;
    case 'frecuente': return `${plural(n)} en los últimos 12 meses (3 o 4).`;
    case 'regular': return `${plural(n)} en los últimos 12 meses.`;
    case 'nuevo': return 'Su único contrato fue en los últimos 90 días.';
    case 'ocasional': return c.contratos_total > 1 ? '1 contrato válido en los últimos 12 meses y otros anteriores.' : 'Su único contrato fue hace más de 90 días.';
    case 'archivado': return 'Cliente archivado; no forma parte de la cartera activa.';
  }
}

export function contarPorCategoria(rows: Pick<Clasificacion, 'categoria'>[]) {
  const out = Object.fromEntries(CATEGORIAS.map(c => [c, 0])) as Record<typeof CATEGORIAS[number], number>;
  for (const r of rows) if (r.categoria !== 'archivado') out[r.categoria]++;
  return out;
}

export const hoyLima = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Lima', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());

export async function fetchClasificacion(): Promise<Clasificacion[]> {
  const { data, error } = await supabase.rpc('clasificacion_comercial_clientes', { p_fecha: hoyLima() });
  if (error) throw error;
  return (data ?? []) as Clasificacion[];
}

export async function fetchMarcas(clienteId: string) {
  const { data, error } = await supabase.from('cliente_clasificacion_marcas').select('id,accion,motivo,user_id,created_at').eq('cliente_id', clienteId).order('created_at', { ascending: false });
  if (error) throw error;
  return data ?? [];
}

export async function marcarCliente(clienteId: string, accion: AccionMarca, motivo: string) {
  if (motivo.trim().length < 5) throw new Error('Escriba un motivo (mínimo 5 caracteres).');
  const { error } = await supabase.rpc('marcar_clasificacion_cliente', { p_cliente: clienteId, p_accion: accion, p_motivo: motivo });
  if (error) throw new Error(error.message);
}
