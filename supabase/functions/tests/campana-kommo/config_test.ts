import { assertEquals } from 'jsr:@std/assert@1';
import { validarPlantilla, type PlantillaKommo } from '../../_shared/campana-kommo.ts';
import { CAMPANA_SALESBOT_ID, CAMPANA_PLANTILLA_ID, SALESBOT_CUMPLEANOS_V3_ID, REQUISITO_PLANTILLA_CAMPANA, CAMPANA_TEXTO_APROBADO } from '../../_shared/campana-config.ts';
import { clasificarRespuestaBaja } from '../../_shared/campana-baja.ts';
import { interpretarAlcanceQA, procesarUnoManual, type DepsManual } from '../../_shared/campana-procesar-manual.ts';

// Copia de la respuesta real leída de Kommo (incluye el salto final).
const real: PlantillaKommo = { id: 145739, type: 'waba', name: 'dj_fidelizacion_clientes_v1', content: CAMPANA_TEXTO_APROBADO + '\n',
  waba_category: 'MARKETING', waba_language: 'es', _embedded: { reviews: [{ source_id: 31554, status: 'approved' }] } };

Deno.test('verified ids are linked and distinct from V3', () => {
  assertEquals(CAMPANA_SALESBOT_ID, 209475); assertEquals(CAMPANA_PLANTILLA_ID, 145739);
  if ((CAMPANA_SALESBOT_ID as number) === (SALESBOT_CUMPLEANOS_V3_ID as number)) throw new Error('V3 bot reused');
});
Deno.test('real approved template passes validation', () => assertEquals(validarPlantilla(real, REQUISITO_PLANTILLA_CAMPANA), null));
Deno.test('edited template text is blocked', () => assertEquals(validarPlantilla({ ...real, content: real.content.replace('BAJA', 'NO') }, REQUISITO_PLANTILLA_CAMPANA), 'PLANTILLA_TEXTO_DISTINTO'));
Deno.test('BAJA classification', () => {
  for (const t of ['BAJA', 'baja', ' Baja. ', 'bája!', 'Dar de baja', 'STOP']) assertEquals(clasificarRespuestaBaja(t), 'baja');
  for (const t of ['¿El precio baja?', 'quiero la baja de mi contrato']) assertEquals(clasificarRespuestaBaja(t), 'revision');
  for (const t of ['Hola', '', null, 'bajada']) assertEquals(clasificarRespuestaBaja(t as string), 'otro');
});

function deps(over: Partial<DepsManual> = {}, log: string[] = []): DepsManual {
  const d = { id: 'd1', claim_token: 't', kommo_contact_id: 76347399 };
  return {
    esAdmin: async () => true, alcanceQA: async () => ({ campana_id: 'c', kommo_contact_id: 76347399, expira_at: 'x' }),
    audiencia: async () => [{ kommo_contact_id: 76347399, estado: 'pendiente' }, { kommo_contact_id: 9, estado: 'excluido' }], reclamar: async () => [d],
    confirmar: async () => true, lanzar: async () => { log.push('lanzar'); return { estado: 'solicitud_aceptada', codigo: 'HTTP_202' }; },
    registrar: async () => { log.push('registrar'); }, liberar: async () => { log.push('liberar'); }, ...over,
  };
}
Deno.test('manual: one authorized contact is processed once', async () => {
  const log: string[] = []; const r = await procesarUnoManual('c', 76347399, deps({}, log));
  assertEquals(r.estado, 'solicitud_aceptada'); assertEquals(log, ['lanzar', 'registrar']);
});
Deno.test('manual: blocks non-admin, wrong or wider QA list, foreign recipient and failed pre-check', async () => {
  const log: string[] = [];
  assertEquals((await procesarUnoManual('c', 76347399, deps({ esAdmin: async () => false }, log))).codigo, 'NO_ADMIN');
  assertEquals((await procesarUnoManual('c', 76347399, deps({ alcanceQA: async () => ({ campana_id: 'otra', kommo_contact_id: 76347399, expira_at: 'x' }) }, log))).codigo, 'QA_NO_AUTORIZADO');
  assertEquals((await procesarUnoManual('c', 76347399, deps({ alcanceQA: async () => null }, log))).codigo, 'QA_NO_AUTORIZADO');
  assertEquals((await procesarUnoManual('c', 76347399, deps({ audiencia: async () => [{ kommo_contact_id: 76347399, estado: 'pendiente' }, { kommo_contact_id: 5, estado: 'pendiente' }] }, log))).codigo, 'AUDIENCIA_NO_EXCLUSIVA');
  assertEquals((await procesarUnoManual('c', 76347399, deps({ audiencia: async () => [{ kommo_contact_id: 76347399, estado: 'solicitud_aceptada' }] }, log))).codigo, 'YA_PROCESADO');
  assertEquals((await procesarUnoManual('c', 76347399, deps({ audiencia: async () => [{ kommo_contact_id: 76347399, estado: 'incierto' }] }, log))).codigo, 'YA_PROCESADO');
  assertEquals((await procesarUnoManual('c', 76347399, deps({ alcanceQA: async () => { throw new Error('x'); } }, log))).codigo, 'QA_NO_AUTORIZADO');
  assertEquals((await procesarUnoManual('c', 76347399, deps({ reclamar: async () => [{ id: 'x', claim_token: 't', kommo_contact_id: 5 }] }, log))).codigo, 'DESTINATARIO_FUERA_DE_QA');
  assertEquals((await procesarUnoManual('c', 76347399, deps({ confirmar: async () => false }, log))).codigo, 'BLOQUEADO_ANTES_DE_ENVIO');
  assertEquals(log, ['liberar']);
});

Deno.test('QA scope parser is fail-closed', () => {
  const ahora = new Date('2026-12-11T20:00:00Z');
  const ok = JSON.stringify({ campana_id: '11111111-1111-1111-1111-111111111111', kommo_contact_id: 76347399, expira_at: '2026-12-12T02:00:00Z' });
  assertEquals(interpretarAlcanceQA(ok, ahora)?.kommo_contact_id, 76347399);
  for (const raw of [null, '', 'x', '[]', JSON.stringify({ campana_id: '11111111-1111-1111-1111-111111111111', kommo_contact_id: [76347399], expira_at: '2026-12-12T02:00:00Z' }),
    JSON.stringify({ campana_id: '11111111-1111-1111-1111-111111111111', kommo_contact_id: 76347399, expira_at: '2026-12-11T19:00:00Z' }),
    JSON.stringify({ campana_id: '11111111-1111-1111-1111-111111111111', kommo_contact_id: 76347399, expira_at: '2026-12-20T00:00:00Z' }),
    JSON.stringify({ campana_id: '11111111-1111-1111-1111-111111111111', kommo_contact_id: 76347399, expira_at: '2026-12-12T02:00:00Z', extra: 1 })])
    assertEquals(interpretarAlcanceQA(raw, ahora), null);
});
