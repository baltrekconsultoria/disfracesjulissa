import { supabase } from '@/integrations/supabase/client';

/**
 * Autorización comercial opcional que el cliente marca al firmar la aceptación del contrato.
 * El servidor decide y registra (`registrar_consentimiento_contrato_v5`); aquí solo se ofrece la
 * casilla y se informa el resultado. Nunca bloquea ni revierte la contratación.
 */
// Encendido el 15/12/2026 con autorización expresa; poner en false y publicar para desactivar la captura.
export const CONSENTIMIENTO_EN_CONTRATO_HABILITADO = true;
export const AUTORIZACION_COMERCIAL_VERSION = 'CONTRATO-WHATSAPP-V1';
/** Debe coincidir carácter por carácter con la versión guardada en el servidor. */
export const AUTORIZACION_COMERCIAL_TEXTO =
  'Autorizo voluntariamente a Disfraces Julissa a enviarme promociones, novedades, beneficios y solicitudes de cumpleaños por WhatsApp a mi número registrado. Puedo retirar esta autorización en cualquier momento respondiendo BAJA.';

export type ResultadoAceptacion = 'registrado' | 'ya_vigente' | 'bloqueado_baja' | 'datos_no_autorizados' | 'telefono_invalido' | 'telefono_cambio' | 'cliente_archivado';
export type AceptacionContrato = {
  id: string; numero_contrato: string; resultado: ResultadoAceptacion; consentimiento_id: string | null;
  telefono: string | null; texto_version: string; firma_at: string; created_at: string; repetido?: boolean; texto?: string;
};
export type ConstanciaComercial = { texto_version: string; firma_at?: string | null };

export const RESULTADO_ACEPTACION: Record<ResultadoAceptacion, { efectiva: boolean; etiqueta: string; aviso: string }> = {
  registrado: { efectiva: true, etiqueta: 'Autorización registrada', aviso: 'Autorización comercial por WhatsApp registrada.' },
  ya_vigente: { efectiva: true, etiqueta: 'Ya estaba autorizado', aviso: 'El cliente ya tenía una autorización comercial vigente para este número.' },
  bloqueado_baja: { efectiva: false, etiqueta: 'No registrada: número con BAJA', aviso: 'La autorización comercial no se registró: este número tiene una solicitud de BAJA.' },
  datos_no_autorizados: { efectiva: false, etiqueta: 'No registrada: Cláusula 6 en NO', aviso: 'La autorización comercial no se registró: el cliente respondió NO a la Cláusula 6.' },
  telefono_invalido: { efectiva: false, etiqueta: 'No registrada: teléfono no válido', aviso: 'La autorización comercial no se registró: el teléfono del cliente no es válido.' },
  telefono_cambio: { efectiva: false, etiqueta: 'No registrada: el teléfono cambió', aviso: 'La autorización comercial no se registró: el teléfono del cliente cambió después de la firma.' },
  cliente_archivado: { efectiva: false, etiqueta: 'No registrada: cliente archivado', aviso: 'La autorización comercial no se registró: el cliente está archivado.' },
};
export const AVISO_NO_REGISTRADA = 'El contrato se guardó, pero la autorización comercial no se pudo registrar. Un administrador puede registrarla desde la ficha comercial.';

/** La casilla se ofrece solo si la función está encendida y el cliente no respondió NO a la Cláusula 6. */
export function seOfreceAutorizacionComercial(habilitado: boolean, cliente?: { acepta_datos_personales?: boolean | null } | null): boolean {
  return habilitado && !!cliente && cliente.acepta_datos_personales !== false;
}

type Rpc = (name: string, args: Record<string, unknown>) => PromiseLike<{ data: unknown; error: { message: string } | null }>;
export type RegistroContrato =
  | { estado: 'omitido' }
  | { estado: 'ok'; aceptacion: AceptacionContrato; constancia: ConstanciaComercial | null; aviso: string }
  | { estado: 'error'; aviso: string };

/**
 * Registra la autorización SOLO si la casilla fue marcada y la firma ya quedó guardada.
 * Nunca lanza: un fallo aquí no debe afectar al contrato.
 */
export function crearRegistroConsentimientoContrato(rpc: Rpc, habilitado: boolean) {
  return async (numeroContrato: string | null | undefined, casillaMarcada: boolean, firmaGuardada: boolean): Promise<RegistroContrato> => {
    if (!habilitado || casillaMarcada !== true || !firmaGuardada || !numeroContrato) return { estado: 'omitido' };
    try {
      const { data, error } = await rpc('registrar_consentimiento_contrato_v5', {
        p_numero_contrato: numeroContrato, p_texto_version: AUTORIZACION_COMERCIAL_VERSION, p_texto: AUTORIZACION_COMERCIAL_TEXTO,
      });
      const a = data as AceptacionContrato | null;
      if (error || !a || !RESULTADO_ACEPTACION[a.resultado]) return { estado: 'error', aviso: AVISO_NO_REGISTRADA };
      const info = RESULTADO_ACEPTACION[a.resultado];
      return { estado: 'ok', aceptacion: a, aviso: info.aviso, constancia: info.efectiva ? { texto_version: a.texto_version, firma_at: a.firma_at } : null };
    } catch {
      return { estado: 'error', aviso: AVISO_NO_REGISTRADA };
    }
  };
}
const rpcReal: Rpc = (name, args) => supabase.rpc(name as never, args as never) as unknown as ReturnType<Rpc>;
export const registrarConsentimientoContrato = crearRegistroConsentimientoContrato(rpcReal, CONSENTIMIENTO_EN_CONTRATO_HABILITADO);

/** Constancia para el PDF. Contratos sin autorización efectiva (todos los anteriores) devuelven null. */
export async function consultarConstanciaComercial(numeroContrato: string, habilitado = CONSENTIMIENTO_EN_CONTRATO_HABILITADO, rpc: Rpc = rpcReal): Promise<ConstanciaComercial | null> {
  if (!habilitado || !numeroContrato) return null;
  try {
    const { data, error } = await rpc('constancia_consentimiento_contrato_v5', { p_numero_contrato: numeroContrato });
    const c = data as ConstanciaComercial | null;
    return error || !c?.texto_version ? null : c;
  } catch { return null; }
}
export function textoConstanciaComercial(c: ConstanciaComercial): string {
  return `Autorización comercial por WhatsApp: SÍ. El cliente la otorgó de forma voluntaria al firmar este contrato (texto ${c.texto_version}). Puede retirarla respondiendo BAJA.`;
}

export async function listarAceptacionesContrato(cliente: string): Promise<AceptacionContrato[]> {
  const { data, error } = await rpcReal('listar_aceptaciones_contrato_v5', { p_cliente: cliente });
  if (error) throw new Error(error.message);
  return (data ?? []) as AceptacionContrato[];
}
