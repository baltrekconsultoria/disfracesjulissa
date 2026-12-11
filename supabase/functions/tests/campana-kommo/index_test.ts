import { assertEquals } from 'jsr:@std/assert@1';
import { clasificarLanzamiento, validarPlantilla, lanzarSalesbotCampana, ENVIO_CAMPANAS_HABILITADO, ENTREGA_VERIFICABLE, huellaPlantilla, type PlantillaKommo } from '../../_shared/campana-kommo.ts';

const req = { sourceId: 31554, idioma: 'es', categoria: 'MARKETING' as const, variablesPermitidas: ['contact.name'], textoAprobado: 'Hola {{contact.name}}, promo.' };
const base: PlantillaKommo = { id: 1, type: 'waba', name: 'x', content: 'Hola {{contact.name}}, promo.', waba_category: 'MARKETING', waba_language: 'es', _embedded: { reviews: [{ source_id: 31554, status: 'approved' }] } };

Deno.test('sending and delivery accreditation are off', () => { assertEquals(ENVIO_CAMPANAS_HABILITADO, false); assertEquals(ENTREGA_VERIFICABLE, false); });
Deno.test('202 is accepted request, never delivery', () => assertEquals(clasificarLanzamiento({ status: 202 }).estado, 'solicitud_aceptada'));
Deno.test('definitive errors', () => { for (const s of [400, 401, 403, 404, 422]) assertEquals(clasificarLanzamiento({ status: s }).estado, 'error_definitivo'); });
Deno.test('timeout, network and 5xx are uncertain', () => {
  assertEquals(clasificarLanzamiento({ error: 'timeout' }).estado, 'incierto');
  assertEquals(clasificarLanzamiento({ error: 'network' }).estado, 'incierto');
  assertEquals(clasificarLanzamiento({ status: 502 }).estado, 'incierto');
});
Deno.test('429 not received may return to pending', () => assertEquals(clasificarLanzamiento({ status: 429 }), { estado: 'pendiente', codigo: 'HTTP_429', no_recibido: true }));
Deno.test('approved template ok', () => assertEquals(validarPlantilla(base, req), null));
Deno.test('template rules', () => {
  assertEquals(validarPlantilla(null, req), 'PLANTILLA_INEXISTENTE');
  assertEquals(validarPlantilla({ ...base, type: 'amocrm' }, req), 'PLANTILLA_NO_WABA');
  assertEquals(validarPlantilla({ ...base, _embedded: { reviews: [] } }, req), 'PLANTILLA_NO_APROBADA');
  assertEquals(validarPlantilla({ ...base, _embedded: { reviews: [{ source_id: 999, status: 'approved' }] } }, req), 'PLANTILLA_NO_APROBADA');
  assertEquals(validarPlantilla({ ...base, waba_language: 'en' }, req), 'PLANTILLA_IDIOMA');
  assertEquals(validarPlantilla({ ...base, waba_category: 'UTILITY' }, req), 'PLANTILLA_CATEGORIA');
  assertEquals(validarPlantilla({ ...base, content: 'Hola {{lead.cf.1}}' }, req), 'PLANTILLA_VARIABLES');
  assertEquals(validarPlantilla({ ...base, content: 'Hola {{contact.name}}, otra.' }, req), 'PLANTILLA_TEXTO_DISTINTO');
});
Deno.test('fingerprint changes with content', () => { if (huellaPlantilla(base) === huellaPlantilla({ ...base, content: 'y' })) throw new Error('same'); });
Deno.test('adapter never calls Kommo while disabled', async () => {
  let calls = 0;
  const r = await lanzarSalesbotCampana({ subdomain: 'x', token: 't' }, 1, { id: 'd', claim_token: 'c', kommo_contact_id: 1 }, { fetchImpl: (() => { calls++; return Promise.resolve(new Response('', { status: 202 })); }) as typeof fetch });
  assertEquals(calls, 0); assertEquals(r.codigo, 'ENVIO_DESHABILITADO');
});
