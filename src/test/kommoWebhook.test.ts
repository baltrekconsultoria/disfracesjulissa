import { describe, it, expect } from 'vitest';
import {
  parseKommoWebhook,
  filterEvents,
  buildDedupeKey,
} from '../../supabase/functions/_shared/kommo-webhook.ts';

const body =
  'account[id]=31234567' +
  '&leads[status][0][id]=62402169' +
  '&leads[status][0][status_id]=110350100' +
  '&leads[status][0][old_status_id]=96344683' +
  '&leads[status][0][pipeline_id]=12309759' +
  '&leads[status][0][last_modified]=1755600000';

describe('parseKommoWebhook', () => {
  it('parsea un evento x-www-form-urlencoded de cambio de etapa', () => {
    const [e] = parseKommoWebhook(new URLSearchParams(body));
    expect(e.leadId).toBe(62402169);
    expect(e.statusId).toBe(110350100);
    expect(e.oldStatusId).toBe(96344683);
    expect(e.pipelineId).toBe(12309759);
    expect(e.lastModified).toBe(1755600000);
    expect(e.accountId).toBe(31234567);
  });

  it('soporta múltiples índices N', () => {
    const multi = new URLSearchParams(
      body +
        '&leads[status][1][id]=62402991' +
        '&leads[status][1][status_id]=96344683' +
        '&leads[status][1][pipeline_id]=12309759',
    );
    const events = parseKommoWebhook(multi);
    expect(events.map((e) => e.leadId)).toEqual([62402169, 62402991]);
  });

  it('ignora otros eventos silenciosamente', () => {
    const otros = new URLSearchParams(
      'account[id]=1&leads[add][0][id]=5&contacts[update][0][id]=9&tasks[add][0][id]=3',
    );
    expect(parseKommoWebhook(otros)).toEqual([]);
  });

  it('ignora eventos sin lead id válido', () => {
    const malo = new URLSearchParams('leads[status][0][status_id]=1&leads[status][0][id]=abc');
    expect(parseKommoWebhook(malo)).toEqual([]);
  });

  it('genera dedupeKey determinista', () => {
    const a = parseKommoWebhook(new URLSearchParams(body))[0];
    const b = parseKommoWebhook(new URLSearchParams(body))[0];
    expect(a.dedupeKey).toBe(b.dedupeKey);
    expect(a.dedupeKey).toBe('31234567:62402169:110350100:1755600000');
  });

  it('dedupeKey cambia con last_modified', () => {
    const k1 = buildDedupeKey({ accountId: 1, leadId: 2, statusId: 3, lastModified: 4 });
    const k2 = buildDedupeKey({ accountId: 1, leadId: 2, statusId: 3, lastModified: 5 });
    expect(k1).not.toBe(k2);
    expect(buildDedupeKey({ accountId: null, leadId: 2, statusId: null, lastModified: null }))
      .toBe('na:2:na:na');
  });

  it('acepta pares desde FormData normalizado (array de tuplas)', () => {
    const pairs: [string, string][] = [
      ['leads[status][0][id]', '77'],
      ['leads[status][0][status_id]', '96344683'],
    ];
    expect(parseKommoWebhook(pairs)[0].leadId).toBe(77);
  });

  it('filtra por embudo y etapa esperados', () => {
    const events = parseKommoWebhook(new URLSearchParams(body));
    expect(filterEvents(events, { pipelineId: 12309759, statusId: 110350100 })).toHaveLength(1);
    expect(filterEvents(events, { pipelineId: 12309759, statusId: 95238179 })).toHaveLength(0);
    expect(filterEvents(events, { pipelineId: 999, statusId: 110350100 })).toHaveLength(0);
  });

  it('rechaza evento con status_id correcto pero sin pipeline_id', () => {
    const sinPipeline = new URLSearchParams(
      'account[id]=31234567' +
        '&leads[status][0][id]=62402169' +
        '&leads[status][0][status_id]=110350100' +
        '&leads[status][0][old_status_id]=96344683' +
        '&leads[status][0][last_modified]=1755600001',
    );
    const events = parseKommoWebhook(sinPipeline);
    expect(events[0].statusId).toBe(110350100);
    expect(events[0].pipelineId).toBeNull();
    expect(filterEvents(events, { pipelineId: 12309759, statusId: 110350100 })).toHaveLength(0);
  });
});
