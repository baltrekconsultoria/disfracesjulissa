/**
 * Detección de alquileres "legado": registros anteriores al flujo actual de
 * contratos (montos, PDF y firmas ACEPTADO/RECIBÍ). Sirve solo para señalizarlos
 * visualmente y evitar que se interpreten como contratos incompletos o perdidos.
 */

export const MARCADOR_IDENTIDAD_NO_VERIFICADA = "CLIENTE MOSTRADOR";

export interface AlquilerLegadoLike {
  contrato_generado_at?: string | null;
  firma_cliente_at?: string | null;
  firma_recibi_at?: string | null;
  total?: number | string | null;
}

/**
 * Un alquiler es legado cuando no tiene PDF de contrato, ni firma ACEPTADO,
 * ni firma RECIBÍ, ni monto total registrado.
 */
export function esAlquilerLegado(a: AlquilerLegadoLike | null | undefined): boolean {
  if (!a) return false;
  return (
    !a.contrato_generado_at &&
    !a.firma_cliente_at &&
    !a.firma_recibi_at &&
    (a.total === null || a.total === undefined || Number(a.total) === 0)
  );
}

/**
 * La identidad sellada no es confiable cuando el backfill histórico no pudo
 * recuperar un nombre real y dejó el marcador genérico.
 */
export function identidadNoVerificada(nombreSnapshot: string | null | undefined): boolean {
  if (!nombreSnapshot) return true;
  return nombreSnapshot.trim().toUpperCase() === MARCADOR_IDENTIDAD_NO_VERIFICADA;
}
