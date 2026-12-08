import { describe, expect, it, vi } from 'vitest';
import { handleDeleteCliente } from '../../supabase/functions/admin-delete-cliente/handler';
const id='00000000-0000-4000-8000-000000000001';
const make=(body: string = JSON.stringify({cliente_id:id,modo:'hard'}),method='POST',auth='Bearer synthetic')=>new Request('http://function.invalid',{method,headers:auth?{Authorization:auth}:{},...(method==='POST'?{body}: {})});
function deps(auth=true, data:unknown={success:true,modo:'hard',resumen:{pagos:1}},error:{code?:string}|null=null){
 const authenticate=vi.fn().mockResolvedValue(auth), manage=vi.fn().mockResolvedValue({data,error});
 return { authenticate,manage, factory:vi.fn(()=>({authenticate,manage})) };
}
describe('admin-delete-cliente HTTP simulado',()=>{
 it('OPTIONS no crea cliente ni invoca RPC',async()=>{const x=deps();expect((await handleDeleteCliente(make('','OPTIONS'),x.factory)).status).toBe(200);expect(x.factory).not.toHaveBeenCalled()});
 it('rechaza método y autorización ausente',async()=>{const x=deps();expect((await handleDeleteCliente(make('','GET'),x.factory)).status).toBe(405);expect((await handleDeleteCliente(make(undefined,'POST',''),x.factory)).status).toBe(401);expect(x.manage).not.toHaveBeenCalled()});
 it('rechaza JWT inválido',async()=>{const x=deps(false);expect((await handleDeleteCliente(make(),x.factory)).status).toBe(401);expect(x.manage).not.toHaveBeenCalled()});
 it('rechaza JSON malformado y parámetros sin invocar RPC',async()=>{const x=deps();expect((await handleDeleteCliente(make('{'),x.factory)).status).toBe(400);expect((await handleDeleteCliente(make('{}'),x.factory)).status).toBe(400);expect(x.manage).not.toHaveBeenCalled()});
 it('deniega no administrador',async()=>{const x=deps(true,null,{code:'42501'});expect((await handleDeleteCliente(make(),x.factory)).status).toBe(403);expect(x.manage).toHaveBeenCalledTimes(1)});
 it('cliente inexistente y conflictos conservan datos',async()=>{for(const [code,status] of [['not_found',404],['consent_restricted',409],['active_rentals',409]] as const){const x=deps(true,{error:'bloqueado',code,en_curso:1,contratos:['QA-1']});const r=await handleDeleteCliente(make(),x.factory);expect(r.status).toBe(status);expect((await r.json()).contratos).toEqual(['QA-1']);expect(x.manage).toHaveBeenCalledTimes(1)}});
 it('devuelve éxito y realiza una sola llamada RPC',async()=>{const x=deps();const r=await handleDeleteCliente(make(),x.factory);expect(r.status).toBe(200);expect(await r.json()).toMatchObject({success:true,modo:'hard',resumen:{pagos:1}});expect(x.manage).toHaveBeenCalledTimes(1);expect(x.manage).toHaveBeenCalledWith(id,'hard')});
 it('archiva y rechaza RPC inválida o fallida',async()=>{const x=deps(true,{success:true,modo:'archive'});expect((await handleDeleteCliente(make(JSON.stringify({cliente_id:id,modo:'archive'})),x.factory)).status).toBe(200);const bad=deps(true,null,{code:'XX000'});expect((await handleDeleteCliente(make(),bad.factory)).status).toBe(500);const invalid=deps(true,{});expect((await handleDeleteCliente(make(),invalid.factory)).status).toBe(500)});
});
