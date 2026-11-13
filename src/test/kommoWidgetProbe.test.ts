import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const manifest = JSON.parse(readFileSync('kommo-widget-prueba/manifest.json', 'utf8'));
const es = JSON.parse(readFileSync('kommo-widget-prueba/i18n/es.json', 'utf8'));
const en = JSON.parse(readFileSync('kommo-widget-prueba/i18n/en.json', 'utf8'));
const script = readFileSync('kommo-widget-prueba/script.js', 'utf8');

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
    expect(manifest.widget.version).toBe('0.1.4');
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

  it('declara probe_ready sin reemplazar los controles del manifiesto', () => {
    const widget = loadWidget();
    expect(widget.callbacks.salesbotDesignerSettings({}, () => '<row/>', {})).toEqual({ exits: [{ code: 'probe_ready', title: 'Probe ready (no request)' }] });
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

  it('conserva la accion original inerte por defecto y habilitada solo con su frase y URL', () => {
    const save = loadWidget().callbacks.onSalesbotDesignerSave;
    expect(JSON.parse(save('probe_action', {}))).toEqual(inert);
    expect(JSON.parse(save('probe_action', { probe_url: 'https://example.test', enable_request: 'incorrecto' }))).toEqual(inert);
    expect(JSON.parse(save('probe_action', { probe_url: 'https://example.test', enable_request: 'ENABLE_WIDGET_REQUEST_PROBE' }))[0].question[0].handler).toBe('widget_request');
    expect(manifest.salesbot_designer.probe_action.settings.probe_url.manual).toBe(true);
    expect(manifest.salesbot_designer.probe_action.settings.enable_request.manual).toBe(true);
  });

  it('no ejecuta solicitudes HTTP al inicializar ni al generar el flujo', () => {
    const widget = loadWidget();
    for (const callback of ['settings', 'init', 'bind_actions', 'render']) expect(widget.callbacks[callback]()).toBe(true);
    expect(script).not.toMatch(/\b(fetch|XMLHttpRequest|ajax)\s*\(/);
    expect(JSON.parse(widget.callbacks.onSalesbotDesignerSave('qa_capture_attempt', complete))[0].question[0].handler).toBe('widget_request');
  });
});

describe('parametros literales guardados por el diseñador', () => {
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
