import { assertEquals } from 'jsr:@std/assert@1';
import { procesarLote, OPCIONES_LOTE, type DepsLote, type FilaLote } from './lote.ts';
import type { Clasificacion } from '../_shared/campana-kommo.ts';
import { telefonoContactoCoincide, validarRecursosCampana } from '../_shared/campana-recursos.ts';
import { CAMPANA_TEXTO_APROBADO } from '../_shared/campana-config.ts';

const o = { ...OPCIONES_LOTE, pausaMs: 0, esperaLimiteMs: 0 };
function sim(n: number, over: Partial<DepsLote> = {}, resultado: (d: FilaLote) => Clasificacion = () => ({ estado: 'solicitud_aceptada', codigo: 'HTTP_202' })) {
  const cola: FilaLote[] = Array.from({ length: n }, (_, i) => ({ id: `d${i}`, claim_token: `t${i}`, kommo_contact_id: i + 1, telefono: '+51900000001' }));
  const log = { lanzados: [] as string[], cierres: [] as string[], registrados: [] as string[] };
  let estado = 'en_ejecucion';
  const deps: DepsLote = {
    iniciar: async () => estado === 'en_ejecucion' ? { ok: true, pendientes: cola.length } : { ok: false, codigo: 'NO_EN_EJECUCION' },
    verificarRecursos: async () => null,
    reclamar: async () => cola.slice(0, 1),
    verificarContacto: async () => 'ok',
    confirmar: async () => true,
    lanzar: async (d) => { log.lanzados.push(d.id); return resultado(d); },
    registrar: async (d, c) => { log.registrados.push(`${d.id}:${c.estado}`); if (c.estado !== 'pendiente') cola.shift(); return true; },
    cerrar: async (accion, codigo) => { log.cierres.push(`${accion}:${codigo}`); if (accion === 'pausar') estado = 'pausada'; else if (!cola.length) estado = 'finalizada';
      return { ok: true, estado, pendientes: cola.length, codigo: estado === 'finalizada' ? 'FINALIZADA' : codigo }; },
    ...over,
  };
  return { deps, log };
}
Deno.test('each recipient is launched once and the campaign finishes', async () => {
  const { deps, log } = sim(4); const r = await procesarLote(deps, o);
  assertEquals([r.codigo, r.continuar, r.aceptadas], ['FINALIZADA', false, 4]); assertEquals(log.lanzados, ['d0', 'd1', 'd2', 'd3']);
});
Deno.test('unavailable template or bot pauses before any launch', async () => {
  const { deps, log } = sim(3, { verificarRecursos: async () => 'PLANTILLA_TEXTO_DISTINTO' }); const r = await procesarLote(deps, o);
  assertEquals(r.codigo, 'PLANTILLA_TEXTO_DISTINTO'); assertEquals(log.lanzados, []); assertEquals(log.cierres, ['pausar:PLANTILLA_TEXTO_DISTINTO']);
});
Deno.test('a recipient rejected by the pre-send check is never launched', async () => {
  const { deps, log } = sim(1, { confirmar: async () => false, reclamar: (() => { let n = 0; return async () => n++ ? [] : [{ id: 'd0', claim_token: 't0', kommo_contact_id: 1, telefono: null }]; })() });
  const r = await procesarLote(deps, o); assertEquals(log.lanzados, []); assertEquals(r.codigo, 'SIN_AVANCE');
});
Deno.test('three consecutive uncertain results pause; none is repeated', async () => {
  const { deps, log } = sim(6, {}, () => ({ estado: 'incierto', codigo: 'TIMEOUT' })); const r = await procesarLote(deps, o);
  assertEquals(r.codigo, 'FALLOS_CONSECUTIVOS'); assertEquals(log.lanzados, ['d0', 'd1', 'd2']);
});
Deno.test('repeated rate limiting pauses instead of hammering Kommo', async () => {
  const { deps, log } = sim(2, {}, () => ({ estado: 'pendiente', codigo: 'HTTP_429', no_recibido: true })); const r = await procesarLote(deps, o);
  assertEquals(r.codigo, 'KOMMO_LIMITE'); assertEquals(log.lanzados.length, 3);
});
Deno.test('a result that cannot be stored stops the batch', async () => {
  const { deps, log } = sim(3, { registrar: async () => false }); const r = await procesarLote(deps, o);
  assertEquals(r.codigo, 'RESULTADO_NO_PERSISTIDO'); assertEquals(log.lanzados, ['d0']);
});
Deno.test('Kommo contact check unavailable: no launch, back to pending, pause after three', async () => {
  const { deps, log } = sim(2, { verificarContacto: async () => 'no_disponible' }); const r = await procesarLote(deps, o);
  assertEquals(r.codigo, 'KOMMO_NO_DISPONIBLE'); assertEquals(log.lanzados, []); assertEquals(log.registrados, ['d0:pendiente', 'd0:pendiente', 'd0:pendiente']);
});
Deno.test('pause or cancel between recipients stops the batch', async () => {
  let n = 0; const base = sim(5); const { deps, log } = sim(5, { iniciar: async () => ++n > 3 ? { ok: false, codigo: 'NO_EN_EJECUCION' } : base.deps.iniciar() });
  const r = await procesarLote(deps, o); assertEquals(r.codigo, 'NO_EN_EJECUCION'); assertEquals(log.lanzados.length, 2); assertEquals(r.continuar, false);
});
Deno.test('Kommo contact phones must all equal the consented number', () => {
  const c = (v: string[]) => ({ id: 7, custom_fields_values: [{ field_code: 'PHONE', values: v.map((value) => ({ value })) }] });
  assertEquals(telefonoContactoCoincide(c(['964 611 716']), 7, '+51964611716'), true);
  assertEquals(telefonoContactoCoincide(c(['+51964611716', '+51999999999']), 7, '+51964611716'), false);
  assertEquals(telefonoContactoCoincide(c([]), 7, '+51964611716'), false);
  assertEquals(telefonoContactoCoincide(c(['+51964611716']), 8, '+51964611716'), false);
});
Deno.test('campaign resources: active bot 209475 and approved template with the exact text', () => {
  const p = { id: 145739, type: 'waba', name: 'x', content: CAMPANA_TEXTO_APROBADO, waba_category: 'MARKETING', waba_language: 'es', _embedded: { reviews: [{ source_id: 31554, status: 'approved' }] } };
  assertEquals(validarRecursosCampana({ id: 209475, settings: { active: true } }, p), null);
  assertEquals(validarRecursosCampana({ id: 209475, settings: { active: false } }, p), 'BOT_NO_DISPONIBLE');
  assertEquals(validarRecursosCampana({ id: 209475, settings: { active: true } }, { ...p, content: 'Otro texto' }), 'PLANTILLA_TEXTO_DISTINTO');
  assertEquals(validarRecursosCampana({ id: 209475, settings: { active: true } }, { ...p, _embedded: { reviews: [{ source_id: 31554, status: 'paused' }] } }), 'PLANTILLA_NO_APROBADA');
});
