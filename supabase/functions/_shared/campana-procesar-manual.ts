// Comercial V5 — procesamiento manual de UN destinatario autorizado. PREPARADO, NO INVOCADO NI DESPLEGADO.
// Orden: lista QA exacta → reclamar 1 → confirmar_antes_de_envio_v5 → Salesbot → registrar_resultado_v5.
import type { Clasificacion, Destinatario } from './campana-kommo.ts';

export type DepsManual = {
  esAdmin: () => Promise<boolean>;
  listaQA: () => Promise<number[]>; // contactos Kommo autorizados explícitamente (control privado, fail-closed)
  reclamar: (campana: string, limite: 1) => Promise<Destinatario[]>;
  confirmar: (d: Destinatario) => Promise<boolean>;
  lanzar: (d: Destinatario) => Promise<Clasificacion>;
  registrar: (d: Destinatario, c: Clasificacion) => Promise<void>;
  liberar: (d: Destinatario, motivo: string) => Promise<void>;
};
export type ResultadoManual = { codigo: string; estado?: Clasificacion['estado'] };

export async function procesarUnoManual(campana: string, contactoEsperado: number, deps: DepsManual): Promise<ResultadoManual> {
  if (!(await deps.esAdmin())) return { codigo: 'NO_ADMIN' };
  const lista = await deps.listaQA().catch(() => null);
  if (!lista || lista.length !== 1 || lista[0] !== contactoEsperado) return { codigo: 'QA_NO_AUTORIZADO' };
  const reclamados = await deps.reclamar(campana, 1);
  if (reclamados.length === 0) return { codigo: 'SIN_DESTINATARIO' };
  const d = reclamados[0];
  if (reclamados.length !== 1 || d.kommo_contact_id !== contactoEsperado) {
    for (const r of reclamados) await deps.liberar(r, 'FUERA_DE_QA');
    return { codigo: 'DESTINATARIO_FUERA_DE_QA' };
  }
  if (!(await deps.confirmar(d))) return { codigo: 'BLOQUEADO_ANTES_DE_ENVIO' };
  const c = await deps.lanzar(d);
  await deps.registrar(d, c);
  return { codigo: c.codigo, estado: c.estado };
}
