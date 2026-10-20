import { describe, expect, it, vi } from 'vitest';
import { act, renderHook } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { ReactNode } from 'react';
const state=vi.hoisted(()=>({rows:[] as Record<string,unknown>[]}));
vi.mock('@/integrations/supabase/client',()=>({supabase:{auth:{getUser:async()=>({data:{user:{id:'mock-staff'}}})},from:(table:string)=>{
 const c:any={insert:(payload:any)=>{
   if(table==='alquileres')state.rows.push({...payload,id:`row-${state.rows.length+1}`,numero_contrato:payload.numero_contrato??'QA-ONE'});
   return c;
 },select:()=>c,single:async()=>({data:state.rows[state.rows.length-1],error:null}),then:(resolve:any)=>Promise.resolve({data:null,error:null}).then(resolve)};return c;
}}}));
vi.mock('sonner',()=>({toast:{success:vi.fn(),error:vi.fn(),warning:vi.fn()}}));
import {useCreateAlquilerGrupo} from '@/hooks/useAlquileres';
describe('Phase2C actual group creation with local database double',()=>{
 it('two costumes create exactly one contract, one client and one selected Lead',async()=>{
   state.rows=[];
   const qc=new QueryClient({defaultOptions:{mutations:{retry:false}}});
   const {result}=renderHook(()=>useCreateAlquilerGrupo(),{wrapper:({children}:{children:ReactNode})=><QueryClientProvider client={qc}>{children}</QueryClientProvider>});
   let output:any;
   await act(async()=>{output=await result.current.mutateAsync({cliente_id:'client-qa',kommo_lead_id:2,almacen_destino_id:'store',items:[
     {disfraz_id:'d1',almacen_origen_id:'store',requiere_traslado:false},
     {disfraz_id:'d2',almacen_origen_id:'store',requiere_traslado:false},
   ]});});
   expect(state.rows).toHaveLength(2);expect(output.rows).toHaveLength(2);expect(output.numero_contrato).toBe('QA-ONE');
   for(const row of state.rows){expect(row.numero_contrato).toBe('QA-ONE');expect(row.cliente_id).toBe('client-qa');expect(row.kommo_lead_id).toBe(2);}
   expect(state.rows.map(row=>row.disfraz_id)).toEqual(['d1','d2']);
 });
});