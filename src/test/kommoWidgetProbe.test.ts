import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const manifest = JSON.parse(readFileSync('kommo-widget-prueba/manifest.json', 'utf8'));
const es = JSON.parse(readFileSync('kommo-widget-prueba/i18n/es.json', 'utf8'));
const en = JSON.parse(readFileSync('kommo-widget-prueba/i18n/en.json', 'utf8'));
const script = readFileSync('kommo-widget-prueba/script.js', 'utf8');
const authProbeUrl = 'https://bjfzbpyfnwshdkmdfxcn.supabase.co/functions/v1/kommo-cumpleanos-qa-auth-probe';
const enableAuthProbe = 'ENABLE_QA_AUTH_PROBE';

function loadWidget() {
  let Constructor: new () => { callbacks: Record<string, (...args: any[]) => any> };
  new Function('define', script)((_dependencies: string[], factory: () => typeof Constructor) => {
    Constructor = factory();
  });
  return new Constructor!();
}

describe('widget privado de prueba', () => {
  const qa = manifest.salesbot_designer.qa_capture_attempt.settings;
  const qaKeys = ['qa_prepare_url', 'qa_enable', 'qa_attempt_field_id', 'qa_response_field_id', 'qa_response_attempt_field_id'];

  it('declara los cinco controles QA con tipos del SDK y etiquetas i18n resueltas', () => {
    expect(manifest.widget.version).toBe('0.1.6');
    expect(Object.keys(qa)).toEqual(qaKeys);
    expect(qa.qa_prepare_url.type).toBe('url');
    expect(qa.qa_enable.type).toBe('text');
    expect(qa.qa_attempt_field_id.type).toBe('numeric');
    expect(qa.qa_response_field_id.type).toBe('numeric');
    expect(qa.qa_response_attempt_field_id.type).toBe('numeric');
    for (const key of qaKeys) {
      expect(qa[key].manual).toBeUndefined();
      expect(qa[key].default_value).toBe('');
      const translationKey = qa[key].name.replace('salesbot.', '');
      expect(es.salesbot[translationKey]).toEqual(expect.any(String));
      expect(en.salesbot[translationKey]).toEqual(expect.any(String));
    }
    expect(es.salesbot.qa_capture_attempt).toBe('QA: preparar UUID de intento');
  });

  it('anuncia las salidas diagnósticas solo en probe_action y preserva la salida del intento QA', () => {
    const widget = loadWidget();
    const body = (field: string) => ({
      find: (selector: string) => ({ length: selector === `[data-field-name="${field}"]` ? 1 : 0 }),
    });
    const { exits } = widget.callbacks.salesbotDesignerSettings(body('probe_url'));
    expect(exits.map(({ code }: { code: string }) => code)).toEqual(['probe_ready', 'qa_auth_ok', 'qa_auth_fail']);
    expect(widget.callbacks.salesbotDesignerSettings(body('qa_prepare_url'))).toEqual({ exits: [exits[0]] });
    expect(script).not.toContain('.replaceWith(');
    expect(script).not.toContain('renderRow(');
  });

  it('preserva los cinco parametros QA en el flujo generado', () => {
    const widget = loadWidget();
    const params = { qa_prepare_url: 'https://bjfzbpyfnwshdkmdfxcn.supabase.co/functions/v1/kommo-cumpleanos-qa-preparar', qa_enable: 'ENABLE_QA_CAPTURE_ATTEMPT', qa_attempt_field_id: '3914877', qa_response_field_id: '3914879', qa_response_attempt_field_id: '3914881' };
    const flow = JSON.parse(widget.callbacks.onSalesbotDesignerSave('qa_capture_attempt', params));
    expect(flow[0].question[0].params.url).toBe(params.qa_prepare_url);
    expect(flow[1].question[0].params.params.custom_fields_id).toBe(3914877);
    expect(flow[1].answer[0].params.params.custom_fields_id).toBe(3914879);
    expect(flow[1].answer[1].params.params.custom_fields_id).toBe(3914881);
    expect(flow[1].answer.at(-1)).toEqual({ handler: 'exits', params: { value: 'probe_ready' } });
  });

  it('permanece inerte si falta URL, frase o cualquiera de los tres IDs', () => {
    const widget = loadWidget();
    const base = { qa_prepare_url: 'https://qa.example.test/prepare', qa_enable: 'ENABLE_QA_CAPTURE_ATTEMPT', qa_attempt_field_id: '3914877', qa_response_field_id: '3914879', qa_response_attempt_field_id: '3914881' };
    for (const invalid of [{ ...base, qa_prepare_url: '' }, { ...base, qa_enable: '' }, { ...base, qa_attempt_field_id: '0' }, { ...base, qa_response_field_id: 'abc' }, { ...base, qa_response_attempt_field_id: '' }]) {
      expect(JSON.parse(widget.callbacks.onSalesbotDesignerSave('qa_capture_attempt', invalid))).toEqual([{ question: [{ handler: 'exits', params: { value: 'probe_ready' } }], require: [] }]);
    }
  });
});

describe('salvaguardas y compatibilidad del widget', () => {
  const inert = [{ question: [{ handler: 'exits', params: { value: 'probe_ready' } }], require: [] }];
  const complete = { qa_prepare_url: 'https://example.test/prepare', qa_enable: 'ENABLE_QA_CAPTURE_ATTEMPT', qa_attempt_field_id: '11', qa_response_field_id: '12', qa_response_attempt_field_id: '13' };

  it('requiere la frase exacta y cada uno de los cinco parametros', () => {
    const save = loadWidget().callbacks.onSalesbotDesignerSave;
    for (const key of Object.keys(complete)) {
      expect(JSON.parse(save('qa_capture_attempt', { ...complete, [key]: '' }))).toEqual(inert);
    }
    for (const phrase of ['enable_qa_capture_attempt', ' ENABLE_QA_CAPTURE_ATTEMPT', 'ENABLE_QA_CAPTURE_ATTEMPT ']) {
      expect(JSON.parse(save('qa_capture_attempt', { ...complete, qa_enable: phrase }))).toEqual(inert);
    }
    expect(JSON.parse(save('qa_capture_attempt', {}))).toEqual(inert);
  });

  it('invalida la configuración anterior y exige la frase nueva y el endpoint QA exactos', () => {
    const save = loadWidget().callbacks.onSalesbotDesignerSave;
    expect(JSON.parse(save('probe_action', {}))).toEqual(inert);
    for (const params of [
      { probe_url: authProbeUrl, enable_request: 'ENABLE_WIDGET_REQUEST_PROBE' },
      { probe_url: authProbeUrl, enable_request: 'ENABLE_QA_CAPTURE_ATTEMPT' },
      { probe_url: authProbeUrl, enable_request: enableAuthProbe + ' ' },
      { probe_url: 'https://example.test', enable_request: enableAuthProbe },
      { probe_url: authProbeUrl.replace('-auth-probe', '-preparar'), enable_request: enableAuthProbe },
      { probe_url: authProbeUrl + '?legacy=1', enable_request: enableAuthProbe },
      complete,
    ]) {
      expect(JSON.parse(save('probe_action', params))).toEqual(inert);
    }
    expect(JSON.parse(save('probe_action', { probe_url: authProbeUrl, enable_request: enableAuthProbe }))[0].question[0].handler).toBe('widget_request');
    expect(JSON.parse(save('qa_capture_attempt', { probe_url: authProbeUrl, enable_request: enableAuthProbe }))).toEqual(inert);
  });

  it('declara los controles diagnósticos con el selector nativo usado por el intento QA', () => {
    const { probe_action, qa_capture_attempt } = manifest.salesbot_designer;
    for (const [name, reference, type] of [
      ['probe_url', 'qa_prepare_url', 'url'],
      ['enable_request', 'qa_enable', 'text'],
    ]) {
      const field = probe_action.settings[name];
      expect(field).toEqual({ name: 'salesbot.' + name, type, default_value: '' });
      expect(qa_capture_attempt.settings[reference].manual).toBeUndefined();
      expect(qa_capture_attempt.settings[reference].type).toBe(type);
      expect(es.salesbot[name]).toEqual(expect.any(String));
      expect(en.salesbot[name]).toEqual(expect.any(String));
    }
  });

  it('conserva el payload v5 y solo ofrece salida de éxito después del callback para el Lead QA', () => {
    const save = loadWidget().callbacks.onSalesbotDesignerSave;
    const params = { probe_url: authProbeUrl, enable_request: enableAuthProbe };
    expect(JSON.parse(save('unknown_action', params))).toEqual(inert);
    expect(JSON.parse(save('probe_action', params))).toEqual([
      { require: [], question: [
        { handler: 'widget_request', params: { url: params.probe_url, data: {
          purpose: 'disfraces_julissa_widget_compatibility_probe', lead_id: '{{lead.id}}', contact_id: '{{contact.id}}',
        } } },
        { handler: 'goto', params: { type: 'question', step: 1 } },
      ] },
      { require: [], question: [
        { handler: 'conditions', params: {
          logic: 'and', conditions: [
            { term1: '{{json.status}}', term2: 'qa_auth_ok', operation: '=' },
            { term1: '{{lead.id}}', term2: '65255419', operation: '=' },
          ], result: [{ handler: 'exits', params: { value: 'qa_auth_ok' } }],
        } },
        { handler: 'exits', params: { value: 'qa_auth_fail' } },
      ] },
    ]);
  });

  it('no ejecuta solicitudes HTTP al inicializar ni al generar el flujo', () => {
    const widget = loadWidget();
    for (const callback of ['settings', 'init', 'bind_actions', 'render']) expect(widget.callbacks[callback]()).toBe(true);
    expect(script).not.toMatch(/\b(fetch|XMLHttpRequest|ajax)\s*\(/);
    expect(JSON.parse(widget.callbacks.onSalesbotDesignerSave('qa_capture_attempt', complete))[0].question[0].handler).toBe('widget_request');
  });
});

describe('parametros literales guardados por el diseñador', () => {
  it('consume literales restaurados del diagnóstico y deja inerte una reapertura sin habilitación', () => {
    const save = loadWidget().callbacks.onSalesbotDesignerSave;
    const persisted = JSON.stringify({
      widget_source_code: 'probe_action',
      params: { params: { probe_url: authProbeUrl, enable_request: '', value_manual: '' } },
    });
    const reopened = JSON.parse(persisted);
    expect(reopened.params.params.probe_url).toBe(authProbeUrl);
    expect(JSON.parse(save(reopened.widget_source_code, reopened.params.params))).toEqual([
      { question: [{ handler: 'exits', params: { value: 'probe_ready' } }], require: [] },
    ]);
    expect(save(reopened.widget_source_code, { ...reopened.params.params, value_manual: enableAuthProbe }))
      .toBe(save(reopened.widget_source_code, reopened.params.params));
    const enabledFixture = JSON.parse(JSON.stringify({
      ...reopened.params.params, enable_request: enableAuthProbe,
    }));
    expect(JSON.parse(save(reopened.widget_source_code, enabledFixture))[0].question[0])
      .toMatchObject({ handler: 'widget_request', params: { url: authProbeUrl } });
  });
  it('acepta valores restaurados y permanece inerte con habilitacion vacia', () => {
    // El bundle describe custom_value y params.params; esta prueba no ejecuta Kommo.
    const action = { params: { params: { qa_prepare_url: 'https://example.test/prepare', qa_enable: '', qa_attempt_field_id: '11', qa_response_field_id: '12', qa_response_attempt_field_id: '13' } } };
    const restored = JSON.parse(JSON.stringify(action)).params.params;
    const save = loadWidget().callbacks.onSalesbotDesignerSave;
    expect(JSON.parse(save('qa_capture_attempt', restored))).toEqual([{ question: [{ handler: 'exits', params: { value: 'probe_ready' } }], require: [] }]);
    restored.qa_enable = 'ENABLE_QA_CAPTURE_ATTEMPT';
    const flow = JSON.parse(save('qa_capture_attempt', restored));
    expect(flow[0].question[0].params.url).toBe(restored.qa_prepare_url);
    expect(flow[1].question[0].params.params.custom_fields_id).toBe(11);
    expect(flow[1].answer[0].params.params.custom_fields_id).toBe(12);
    expect(flow[1].answer[1].params.params.custom_fields_id).toBe(13);
  });
});
