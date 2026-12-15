// Comercial V5 — un lote de la ejecución general. Lógica pura con dependencias inyectadas.
// Orden por destinatario: renovar arrendamiento → reservar 1 → teléfono del contacto en Kommo →
// confirmar_antes_de_envio_v5 → Salesbot → registrar_resultado_v5. Nunca se repite un resultado incierto.
import type { Clasificacion } from '../_shared/campana-kommo.ts';
import type { VerificacionContacto } from '../_shared/campana-recursos.ts';

export type FilaLote = { id: string; claim_token: string; kommo_contact_id: number; telefono: string | null };
export type Inicio = { ok: boolean; codigo?: string; pendientes?: number; estado?: string };
export type Cierre = { ok: boolean; estado?: string; pendientes?: number; procesando?: number; codigo?: string };
export type DepsLote = {
  iniciar: () => Promise<Inicio>;
  verificarRecursos: () => Promise<string | null>;
  reclamar: () => Promise<FilaLote[]>;
  verificarContacto: (d: FilaLote) => Promise<VerificacionContacto>;
  confirmar: (d: FilaLote) => Promise<boolean>;
  lanzar: (d: FilaLote) => Promise<Clasificacion>;
  registrar: (d: FilaLote, c: Clasificacion) => Promise<boolean>;
  cerrar: (accion: 'liberar' | 'pausar', codigo: string) => Promise<Cierre>;
  ahora?: () => number; esperar?: (ms: number) => Promise<void>;
};
export type OpcionesLote = { presupuestoMs: number; pausaMs: number; esperaLimiteMs: number; maxFallos: number };
export const OPCIONES_LOTE: OpcionesLote = { presupuestoMs: 45_000, pausaMs: 300, esperaLimiteMs: 5_000, maxFallos: 3 };
export type ResultadoLote = { codigo: string; continuar: boolean; estado?: string; aceptadas: number; lanzamientos: number; pendientes?: number };
/** Errores que afectan a todos los destinatarios: se pausa en lugar de agotar la audiencia. */
const SISTEMICOS = new Set(['HTTP_401', 'HTTP_402', 'HTTP_403']);

export async function procesarLote(deps: DepsLote, o: OpcionesLote = OPCIONES_LOTE): Promise<ResultadoLote> {
  const ahora = deps.ahora ?? Date.now; const esperar = deps.esperar ?? ((ms: number) => new Promise<void>((r) => setTimeout(r, ms)));
  const inicio = ahora(); let aceptadas = 0, lanzamientos = 0, fallos = 0, limites = 0, vacios = 0, previo = -1;
  const fin = (codigo: string, c?: Cierre): ResultadoLote => ({ codigo: c?.codigo === 'FINALIZADA' ? 'FINALIZADA' : codigo, estado: c?.estado, pendientes: c?.pendientes,
    continuar: codigo === 'LOTE_COMPLETO' && c?.ok === true && c.estado === 'en_ejecucion' && (c.pendientes ?? 0) > 0, aceptadas, lanzamientos });
  const pausar = async (codigo: string) => fin(codigo, await deps.cerrar('pausar', codigo).catch(() => undefined));
  let i: Inicio;
  try { i = await deps.iniciar(); } catch { return fin('INICIO_NO_DISPONIBLE'); }
  if (!i.ok) return fin(i.codigo ?? 'INICIO_RECHAZADO');
  let recurso: string | null;
  try { recurso = await deps.verificarRecursos(); } catch { recurso = 'KOMMO_NO_DISPONIBLE'; }
  if (recurso) return pausar(recurso);
  while (ahora() - inicio < o.presupuestoMs) {
    // Renueva el arrendamiento y revalida estado, interruptor, vigencia y aprobación antes de cada destinatario.
    try { i = await deps.iniciar(); } catch { return fin('INICIO_NO_DISPONIBLE'); }
    if (!i.ok) return fin(i.codigo ?? 'INICIO_RECHAZADO');
    if ((i.pendientes ?? 0) === 0) break;
    let filas: FilaLote[];
    try { filas = await deps.reclamar(); } catch { return pausar('RESERVA_NO_DISPONIBLE'); }
    if (filas.length === 0) { // todo lo evaluado quedó excluido, o lo tiene otra transacción
      vacios = i.pendientes === previo ? vacios + 1 : 0; previo = i.pendientes ?? 0;
      if (vacios >= 3) return pausar('SIN_AVANCE');
      continue;
    }
    vacios = 0; previo = -1;
    for (const d of filas) {
      const contacto = await deps.verificarContacto(d).catch(() => 'no_disponible' as const);
      if (contacto !== 'ok') { // sin solicitud a Kommo: distinto = definitivo; no disponible = vuelve a pendiente
        const c: Clasificacion = contacto === 'distinto' ? { estado: 'error_definitivo', codigo: 'KOMMO_TELEFONO', no_recibido: true } : { estado: 'pendiente', codigo: 'KOMMO_NO_DISPONIBLE', no_recibido: true };
        if (!(await deps.registrar(d, c).catch(() => false))) return pausar('RESULTADO_NO_PERSISTIDO');
        if (contacto === 'no_disponible' && ++fallos >= o.maxFallos) return pausar('KOMMO_NO_DISPONIBLE');
        continue;
      }
      let ok: boolean;
      try { ok = await deps.confirmar(d); } catch { return pausar('CONFIRMACION_NO_DISPONIBLE'); }
      if (!ok) continue; // excluido, pausado o cancelado por la base de datos: sin llamada externa
      let c: Clasificacion;
      try { c = await deps.lanzar(d); } catch { c = { estado: 'incierto', codigo: 'NETWORK' }; }
      lanzamientos++;
      // Si el resultado no se guarda, la fila queda reservada con solicitud y se recupera como incierta.
      if (!(await deps.registrar(d, c).catch(() => false))) return pausar('RESULTADO_NO_PERSISTIDO');
      if (c.estado === 'solicitud_aceptada') { aceptadas++; fallos = 0; limites = 0; }
      else if (c.estado === 'pendiente') { if (++limites >= o.maxFallos) return pausar('KOMMO_LIMITE'); await esperar(o.esperaLimiteMs); }
      else if (SISTEMICOS.has(c.codigo)) return pausar(`KOMMO_${c.codigo}`);
      else if (++fallos >= o.maxFallos) return pausar('FALLOS_CONSECUTIVOS');
      await esperar(o.pausaMs);
    }
  }
  let c: Cierre;
  try { c = await deps.cerrar('liberar', 'LOTE_COMPLETO'); } catch { return fin('CIERRE_NO_DISPONIBLE'); }
  return fin('LOTE_COMPLETO', c);
}
