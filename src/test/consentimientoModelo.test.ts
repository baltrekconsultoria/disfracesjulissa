import { describe, expect, it } from 'vitest';

// QA-only model: an actual implementation must serialize these operations in SQL.
type Event = { id: string; cliente: string; finalidad: string; canal: string; version: string; evidencia: string; estado: 'aceptado'|'revocado'; secuencia: number };
function submit(events: Event[], input: Omit<Event,'secuencia'>): Event[] {
 const previous=events.find(e=>e.id===input.id);
 if(previous){const {secuencia:_,...original}=previous;if(JSON.stringify(original)!==JSON.stringify(input))throw new Error('idempotencia contradictoria');return events;}
 if(!input.finalidad||!input.canal||!input.version||!input.evidencia)throw new Error('evidencia incompleta');
 const seq=Math.max(0,...events.filter(e=>e.cliente===input.cliente&&e.finalidad===input.finalidad&&e.canal===input.canal).map(e=>e.secuencia))+1;
 return [...events,{...input,secuencia:seq}];
}
const accepted={id:'qa-1',cliente:'qa',finalidad:'qa-promocion',canal:'qa',version:'qa-v1',evidencia:'qa-evidencia',estado:'aceptado' as const};
describe('modelo de consentimiento propuesto: simulación',()=>{
 it('aceptación y revocación preservan evidencia y orden',()=>{let e=submit([],accepted);e=submit(e,{...accepted,id:'qa-2',estado:'revocado'});expect(e.map(x=>x.secuencia)).toEqual([1,2]);expect(e.at(-1)?.estado).toBe('revocado')});
 it('replay idéntico no duplica y cambio de contenido rechaza',()=>{const e=submit([],accepted);expect(submit(e,accepted)).toBe(e);expect(()=>submit(e,{...accepted,estado:'revocado'})).toThrow('idempotencia')});
 it('dos órdenes posibles son serializables, con secuencia por finalidad/canal',()=>{const revoked={...accepted,id:'qa-2',estado:'revocado' as const};for(const order of [[accepted,revoked],[revoked,accepted]]){let events:Event[]=[];for(const input of order)events=submit(events,input);expect(events.map(x=>x.secuencia)).toEqual([1,2]);expect(events.at(-1)?.id).toBe(order[1].id)}});
});
