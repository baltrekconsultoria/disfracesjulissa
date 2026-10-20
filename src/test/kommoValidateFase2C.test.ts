import {afterEach,beforeEach,describe,expect,it,vi} from 'vitest';
import {readFileSync} from 'node:fs';
import {transpileModule,ModuleKind} from 'typescript';
import {z} from 'zod';
import * as leadRules from '../../supabase/functions/_shared/lead-vinculo';
const mocks=vi.hoisted(()=>({getLead:vi.fn(),resolve:vi.fn(),getContact:vi.fn(),handler:null as null|((req:Request)=>Promise<Response>),error:class extends Error{constructor(message:string,public status=0,public retryable=true,public kind='http'){super(message);}}}));
vi.mock('npm:@supabase/supabase-js@2/cors',()=>({corsHeaders:{'Access-Control-Allow-Origin':'*'}}));
vi.mock('npm:zod@3.23.8',async()=>await import('zod'));
vi.mock('../../supabase/functions/_shared/authorize.ts',()=>({authorize:async()=>({ok:true})}));
vi.mock('../../supabase/functions/_shared/kommo.ts',()=>({
 KommoError:mocks.error,getKommoConfig:()=>({}),envNumber:()=>100,
 getLeadWithContacts:mocks.getLead,resolveKommoContact:mocks.resolve,getContact:mocks.getContact,
 getLeadsDeContacto:vi.fn(async()=>[]),normalizePhone:()=>null,customFieldByCode:()=>null,
}));
beforeEach(async()=>{
 vi.resetModules();vi.clearAllMocks();
 vi.stubGlobal('Deno',{serve:(handler:any)=>{mocks.handler=handler;}});
 mocks.resolve.mockResolvedValue({tipo:'unico',contact_id:7});mocks.getContact.mockResolvedValue({id:7,name:'MOCK'});
 const source=readFileSync('supabase/functions/kommo-validate-lead/index.ts','utf8');
 const compiled=transpileModule(source,{compilerOptions:{module:ModuleKind.CommonJS}}).outputText;
 const dependencies:Record<string,unknown>={
  'npm:@supabase/supabase-js@2/cors':{corsHeaders:{'Access-Control-Allow-Origin':'*'}},
  'npm:zod@3.23.8':{z},'../_shared/authorize.ts':{authorize:async()=>({ok:true})},
  '../_shared/lead-vinculo.ts':leadRules,
  '../_shared/kommo.ts':{KommoError:mocks.error,getKommoConfig:()=>({}),envNumber:()=>100,getLeadWithContacts:mocks.getLead,resolveKommoContact:mocks.resolve,getContact:mocks.getContact,getLeadsDeContacto:async()=>[],normalizePhone:()=>null,customFieldByCode:()=>null},
 };
 new Function('require','Deno','exports',compiled)((name:string)=>{if(!(name in dependencies))throw new Error(`Unexpected dependency ${name}`);return dependencies[name];},{serve:(handler:any)=>{mocks.handler=handler;}},{});
});
afterEach(()=>vi.unstubAllGlobals());
async function request(){
 if(!mocks.handler)throw new Error('Handler not initialized');
 const response=await mocks.handler(new Request('http://localhost',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({lead_id:1,contact_id:7})}));
 expect(response.headers.get('Access-Control-Allow-Origin')).toBe('*');return response.json();
}
describe('Phase2C validation handler with synthetic requests',()=>{
 it('real 404 returns nonexistent, not retryable verification failure',async()=>{
  mocks.getLead.mockRejectedValue(new mocks.error('404',404,false));
  expect(await request()).toMatchObject({success:true,valid:false,reason:'lead_not_found'});
 });
 for(const [status,kind] of [[0,'timeout'],[429,'http'],[500,'http'],[0,'invalid_response']] as const){
  it(`${status}/${kind} stays retryable and is never not_found`,async()=>{
   mocks.getLead.mockRejectedValue(new mocks.error('temporary',status,true,kind));
   expect(await request()).toMatchObject({success:false,valid:false,retryable:true,reason:kind});
  });
 }
 it('compatible identity validates exact Lead while conflicting identity blocks',async()=>{
  mocks.getLead.mockResolvedValue({id:1,pipeline_id:100,status_id:5,_embedded:{contacts:[{id:7,is_main:true}]}});
  expect(await request()).toMatchObject({success:true,valid:true,lead_id:1,contact_id:7});
  mocks.resolve.mockResolvedValue({tipo:'unico',contact_id:8});
  expect(await request()).toMatchObject({success:true,valid:false,reason:'identity_conflict'});
 });
});