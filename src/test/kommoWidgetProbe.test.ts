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
});
