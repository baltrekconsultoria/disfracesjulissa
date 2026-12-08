import { describe, it, expect, vi } from 'vitest';
import { createHmac } from 'node:crypto';
import { verifyKommoSalesbotJwt } from './fixtures/kommo-1b/kommo-salesbot-jwt';
import { prepareQaAttempt } from './fixtures/kommo-1b/kommo-cumpleanos-qa';
const enc=(x:unknown)=>Buffer.from(JSON.stringify(x)).toString('base64url');
const claims={account_id:9,subdomain:'qa',entity_type:'leads',entity_id:123,client_uid:'qa-widget'};
const token=(p:unknown,secret='synthetic-key')=>{const a=enc({alg:'HS256',typ:'JWT'}),b=enc(p);return a+'.'+b+'.'+createHmac('sha256',secret).update(a+'.'+b).digest('base64url')};
describe('protocolo widget simulado sin red',()=>{
 it('verifica firma y claims exactos',async()=>{expect(await verifyKommoSalesbotJwt(token(claims),'synthetic-key',claims,100,{strictClaims:true})).toMatchObject(claims);expect(await verifyKommoSalesbotJwt(token({...claims,entity_id:124}),'synthetic-key',claims,100,{strictClaims:true})).toBeNull();expect(await verifyKommoSalesbotJwt(token(claims,'wrong'),'synthetic-key',claims,100,{strictClaims:true})).toBeNull()});
 it('rechaza expiración y nbf futuro',async()=>{expect(await verifyKommoSalesbotJwt(token({...claims,exp:1}),'synthetic-key',claims,100,{strictClaims:true})).toBeNull();expect(await verifyKommoSalesbotJwt(token({...claims,nbf:200}),'synthetic-key',claims,100,{strictClaims:true})).toBeNull()});
 it('un intento duplicado no vuelve a continuar',async()=>{const cont=vi.fn();const store={insert:vi.fn().mockResolvedValue('duplicate'),markContinuation:vi.fn()};expect(await prepareQaAttempt({id:'00000000-0000-4000-8000-000000000001',leadId:123,fingerprint:'qa'},store,cont)).toBe('duplicate_or_open');expect(cont).not.toHaveBeenCalled()});
 it('resultado incierto se conserva sin repetir',async()=>{const cont=vi.fn().mockResolvedValue('unknown');const store={insert:vi.fn().mockResolvedValue('inserted'),markContinuation:vi.fn()};expect(await prepareQaAttempt({id:'00000000-0000-4000-8000-000000000001',leadId:123,fingerprint:'qa'},store,cont,()=> '2026-01-01T00:00:00Z')).toBe('continuation_uncertain');expect(cont).toHaveBeenCalledTimes(1);expect(store.markContinuation).toHaveBeenCalledWith(expect.objectContaining({state:'continuacion_incierta'}))});
});
