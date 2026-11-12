import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

describe('widget privado de prueba', () => {
  const manifest = JSON.parse(readFileSync('kommo-widget-prueba/manifest.json', 'utf8'));
  const script = readFileSync('kommo-widget-prueba/script.js', 'utf8');
  it('declara el handler, sus campos manuales y la salida que devuelve', () => {
    expect(manifest.salesbot_designer.probe_action.settings.probe_url.manual).toBe(true);
    expect(manifest.salesbot_designer.probe_action.settings.enable_request.manual).toBe(true);
    expect(script).toContain('salesbotDesignerSettings');
    expect(script).toContain("code: 'probe_ready'");
    expect(script).toContain("value: 'probe_ready'");
  });
  it('permanece inerte sin reconocimiento explícito y URL HTTPS', () => {
    expect(script).toContain("params.enable_request !== ACK");
    expect(script).toContain("!/^https:\\/\\//.test(params.probe_url || '')");
  });

  it('expone la acción QA sólo con sus cinco parámetros manuales', () => {
    const qa = manifest.salesbot_designer.qa_capture_attempt.settings;
    expect(qa.qa_prepare_url.manual).toBe(true);
    expect(qa.qa_enable.manual).toBe(true);
    expect(qa.qa_attempt_field_id.manual).toBe(true);
    expect(qa.qa_response_field_id.manual).toBe(true);
    expect(qa.qa_response_attempt_field_id.manual).toBe(true);
    expect(script).toContain("params.qa_enable !== 'ENABLE_QA_CAPTURE_ATTEMPT'");
  });
});
