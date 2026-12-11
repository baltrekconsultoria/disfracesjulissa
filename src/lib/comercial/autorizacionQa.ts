import { supabase } from '@/integrations/supabase/client';
import { normalizarTelefonoE164 } from '@/lib/telefono';

// Habilitado tras aplicar 0029; los interruptores de ejecución y envío permanecen independientes y apagados.
export const AUTORIZACION_QA_HABILITADA = true;
const ISO_ZONA = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d+)?)?(Z|[+-]\d{2}:\d{2})$/;

export type EstadoQA = 'vigente' | 'vencida' | 'consumida' | 'revocada';
export type AutorizacionQA = {
  id: string; cliente_id: string; campana_id: string; campana_revision: number; kommo_contact_id: number;
  telefono: string; evidencia: string; otorgado_por: string; otorgado_at: string; expira_at: string;
  estado: 'vigente' | 'consumida' | 'revocada'; estado_actual: EstadoQA; consumido_at: string | null;
  destinatario_id: string | null; resultado: string | null; revocado_at: string | null;
  revocado_por: string | null; motivo_revocacion: string | null; created_at: string;
};
export type RegistroQA = {
  campana_id: string; campana_revision: number; kommo_contact_id: number; telefono: string;
  evidencia: string; otorgado_at: string; expira_at: string;
};
export type RegistroBaja = { mensaje_id: string; telefono: string; kommo_contact_id: number | null; recibido_at: string; evidencia: string };
export type ResultadoBaja = { resultado: string; revocados: number; qa_revocadas: number };

function fechaValida(valor: string) {
  return ISO_ZONA.test(valor) && Number.isFinite(new Date(valor).getTime());
}
export function validarAutorizacionQA(q: RegistroQA, ahora = new Date()) {
  if (!/^[0-9a-f-]{36}$/i.test(q.campana_id) || !Number.isInteger(q.campana_revision) || q.campana_revision < 1) return 'Seleccione una campaña y una versión válidas.';
  if (!Number.isSafeInteger(q.kommo_contact_id) || q.kommo_contact_id < 1) return 'Indique un contacto Kommo válido.';
  if (!normalizarTelefonoE164(q.telefono) || normalizarTelefonoE164(q.telefono) !== q.telefono) return 'Indique el teléfono verificado en formato internacional válido.';
  if (q.evidencia.trim().length < 5) return 'Indique la evidencia de la autorización QA.';
  const otorgado = new Date(q.otorgado_at); const expira = new Date(q.expira_at);
  if (!fechaValida(q.otorgado_at) || !fechaValida(q.expira_at) || otorgado > ahora) return 'Las fechas QA deben incluir zona horaria y el otorgamiento no puede ser futuro.';
  if (expira <= ahora || expira <= otorgado || expira.getTime() - otorgado.getTime() > 48 * 3600_000) return 'El vencimiento QA debe ser futuro y no superar 48 horas desde el otorgamiento.';
  return null;
}
export function validarBajaAdministrativa(b: RegistroBaja, ahora = new Date()) {
  if (!b.mensaje_id.trim() || b.mensaje_id.trim().length > 200) return 'Indique una referencia única de BAJA de hasta 200 caracteres.';
  if (!normalizarTelefonoE164(b.telefono) || normalizarTelefonoE164(b.telefono) !== b.telefono) return 'Indique el teléfono que respondió BAJA en formato internacional válido.';
  if (b.kommo_contact_id !== null && (!Number.isSafeInteger(b.kommo_contact_id) || b.kommo_contact_id < 1)) return 'El contacto Kommo debe ser válido o quedar vacío.';
  if (b.evidencia.trim().length < 5) return 'Describa la evidencia administrativa de BAJA.';
  if (!fechaValida(b.recibido_at) || new Date(b.recibido_at) > ahora) return 'La fecha de BAJA debe incluir zona horaria y no puede ser futura.';
  return null;
}

type Rpc = (name: string, args: Record<string, unknown>) => PromiseLike<{ data: unknown; error: { message: string } | null }>;
async function llamar(rpc: Rpc, habilitado: boolean, name: string, args: Record<string, unknown>) {
  if (!habilitado) throw new Error('La separación de autorizaciones QA está preparada, pero aún no instalada. No se registró nada.');
  const { data, error } = await rpc(name, args);
  if (error) {
    if (name === 'registrar_autorizacion_qa_v5' && error.message === 'QA_IDENTIDAD') {
      throw new Error('No se registró la autorización QA: la ficha debe estar activa y su contacto Kommo y teléfono guardados deben coincidir con los indicados. Un teléfono histórico sin prefijo internacional también puede provocar este bloqueo. Solicite una revisión de la identidad y del formato del teléfono; no cambie la vinculación solo para continuar.');
    }
    throw new Error(error.message);
  }
  return data;
}
export function crearRegistroAutorizacionQA(rpc: Rpc, habilitado: boolean) {
  return async (cliente: string, q: RegistroQA) => {
    const error = validarAutorizacionQA(q); if (error) throw new Error(error);
    return await llamar(rpc, habilitado, 'registrar_autorizacion_qa_v5', {
      p_cliente: cliente, p_campana: q.campana_id, p_revision: q.campana_revision, p_contacto: q.kommo_contact_id,
      p_telefono: q.telefono, p_evidencia: q.evidencia, p_otorgado: q.otorgado_at, p_expira: q.expira_at,
    }) as AutorizacionQA;
  };
}
export function crearRevocacionQA(rpc: Rpc, habilitado: boolean) {
  return async (id: string, evidencia: string) => {
    if (evidencia.trim().length < 5) throw new Error('Indique el motivo de revocación QA.');
    return await llamar(rpc, habilitado, 'revocar_autorizacion_qa_v5', { p_id: id, p_evidencia: evidencia }) as AutorizacionQA;
  };
}
export function crearBajaAdministrativa(rpc: Rpc, habilitado: boolean) {
  return async (b: RegistroBaja) => {
    const error = validarBajaAdministrativa(b); if (error) throw new Error(error);
    const data = await llamar(rpc, habilitado, 'registrar_baja_administrativa_v5', {
      p_mensaje_id: b.mensaje_id.trim(), p_telefono: b.telefono, p_contacto: b.kommo_contact_id,
      p_recibido_at: b.recibido_at, p_evidencia: b.evidencia.trim(),
    });
    return (data as ResultadoBaja[])[0] ?? null;
  };
}

const rpc: Rpc = (name, args) => supabase.rpc(name as never, args as never);
export const registrarAutorizacionQA = crearRegistroAutorizacionQA(rpc, AUTORIZACION_QA_HABILITADA);
export const revocarAutorizacionQA = crearRevocacionQA(rpc, AUTORIZACION_QA_HABILITADA);
export const registrarBajaAdministrativa = crearBajaAdministrativa(rpc, AUTORIZACION_QA_HABILITADA);
export async function consultarAutorizacionesQA(cliente: string) {
  if (!AUTORIZACION_QA_HABILITADA) throw new Error('El historial QA aún no está instalado.');
  const { data, error } = await rpc('listar_autorizaciones_qa_v5', { p_cliente: cliente });
  if (error) throw new Error(error.message); return (data ?? []) as AutorizacionQA[];
}
