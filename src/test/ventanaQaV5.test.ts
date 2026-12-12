import { describe,it,expect } from 'vitest';
import { ventanaVigente,horaPeru } from '@/lib/comercial/ventanaQa';
describe('Ventana QA UI',()=>{
 const base={id:'v',estado_actual:'abierta',habilitada:true,puede_abrir:false,expira_at:'2026-12-12T07:30:00Z'};
 it('only active unexpired server permit enables execution',()=>{expect(ventanaVigente(base,Date.parse('2026-12-12T07:00:00Z'))).toBe(true);});
 it('deadline closes without waiting for next poll',()=>{expect(ventanaVigente(base,Date.parse(base.expira_at))).toBe(false);});
 it('revoked and consumed permits never enable execution',()=>{for(const estado_actual of ['revocada','consumida','inexistente','vencida'])expect(ventanaVigente({...base,estado_actual},Date.parse('2026-12-12T07:00:00Z'))).toBe(false);});
 it('missing permit and server rejection cannot enable',()=>{expect(ventanaVigente(undefined)).toBe(false);expect(ventanaVigente({...base,habilitada:false},Date.parse('2026-12-12T07:00:00Z'))).toBe(false);});
 it('expiration is printed in Peru, not browser timezone',()=>{expect(horaPeru('2026-12-12T07:30:00Z')).toContain('02:30:00');expect(horaPeru('2026-12-12T07:30:00Z')).toContain('UTC-5');});
});
