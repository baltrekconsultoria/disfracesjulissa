import { ALMACEN_CAMPANAS_HABILITADO } from './campanasAlmacen';
import { supabase } from '@/integrations/supabase/client';
import { normalizarTelefonoE164 } from '@/lib/telefono';
export type Consentimiento = { id: string; cliente_id: string; revision: number; estado: 'otorgado' | 'revocado'; telefono: string; origen: string; evidencia: string; texto_version: string; ocurrido_at: string; created_at: string; registrado_por?: string };
export type RegistroConsentimiento = { estado: 'otorgado' | 'revocado'; telefono: string; origen: string; evidencia: string; texto_version: string; ocurrido_at: string };
export function validarConsentimiento(c: RegistroConsentimiento, ahora = new Date()) {
  if (!normalizarTelefonoE164(c.telefono) || normalizarTelefonoE164(c.telefono) !== c.telefono) return 'Indique el teléfono autorizado en formato internacional válido.';
  if (c.origen.trim().length < 3 || c.evidencia.trim().length < 5 || !c.texto_version.trim()) return 'Complete origen, referencia de evidencia y versión del texto autorizado.';
  const fecha = new Date(c.ocurrido_at);
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d+)?)?(Z|[+-]\d{2}:\d{2})$/.test(c.ocurrido_at) || !Number.isFinite(fecha.getTime()) || fecha > ahora) return 'La fecha del consentimiento debe ser válida y no futura.';
  return null;
}
type Rpc = (name: string, args: Record<string, unknown>) => PromiseLike<{ data: unknown; error: { message: string } | null }>;
export function crearRegistroConsentimiento(rpc: Rpc, habilitado: boolean) {
  return async (cliente: string, revision: number | null, c: RegistroConsentimiento) => {
    if (!habilitado) throw new Error('Consentimiento pendiente de autorización del almacenamiento. No se ha registrado nada.');
    const error = validarConsentimiento(c); if (error) throw new Error(error);
    const resultado = await rpc('registrar_consentimiento_v5', { p_cliente: cliente, p_revision: revision, p_estado: c.estado, p_telefono: c.telefono, p_origen: c.origen, p_evidencia: c.evidencia, p_texto_version: c.texto_version, p_ocurrido_at: c.ocurrido_at });
    if (resultado.error) throw new Error(resultado.error.message);
    return resultado.data as Consentimiento;
  };
}
export const registrarConsentimiento = crearRegistroConsentimiento((_name,args) => supabase.rpc('registrar_consentimiento_v5', args as Parameters<typeof supabase.rpc<'registrar_consentimiento_v5'>>[1]), ALMACEN_CAMPANAS_HABILITADO);
export async function consultarConsentimientos(cliente: string) {
  if (!ALMACEN_CAMPANAS_HABILITADO) throw new Error('El historial de consentimiento aún no está instalado.');
  const { data,error } = await supabase.rpc('listar_consentimientos_v5', { p_cliente: cliente });
  if (error) throw error;
  return data as Consentimiento[];
}

// Test-only authorization marker. Stored as 'otorgado' (server has no separate type); must be revoked after the test.
export const ORIGEN_QA = 'AUTORIZACION QA PRUEBA UNICA';
export const TEXTO_QA = 'QA-PRUEBA-UNICA';
export const esAutorizacionQA = (c: Pick<Consentimiento,'origen'|'texto_version'>) => c.origen === ORIGEN_QA || c.texto_version === TEXTO_QA;
