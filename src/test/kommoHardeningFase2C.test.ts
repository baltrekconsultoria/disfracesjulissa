import { afterEach, describe, expect, it, vi } from 'vitest';
import { configuredDniField, findOrCreateContact, getLeadWithContacts, getLeadsDeContacto, KOMMO_TIMEOUT_MS, kommoFetch, resolveKommoContact } from '../../supabase/functions/_shared/kommo';
import { persistContactIdCas } from '../../supabase/functions/_shared/contact-cas';
import { withCrmClaim } from '../../supabase/functions/_shared/crm-claim';

const cfg = {token:'mock',subdomain:'mock'};
const input = {nombre:'QA',dni:'QA123456',telefono:'912345678'};
const contact = {id:7,custom_fields_values:[{field_id:55,values:[{value:input.dni}]},{field_code:'PHONE',values:[{value:input.telefono}]}]};
const response = (data: unknown, status = 200) => new Response(JSON.stringify(data),{status});
function env() { vi.stubGlobal('Deno',{env:{get:(key:string)=>key==='KOMMO_FIELD_DNI'?'55':undefined}}); }
afterEach(()=>{vi.useRealTimers();vi.unstubAllGlobals();});
describe('Phase2C API and uncertain Contact creation',()=>{
  it('malformed contacts 200 is error, never absence',async()=>{
    env(); const fetch=vi.fn(async(_url: unknown, opts: RequestInit = {})=>response({unexpected:true}));vi.stubGlobal('fetch',fetch);
    await expect(findOrCreateContact(cfg,input)).rejects.toMatchObject({kind:'invalid_response',retryable:true});
    expect(fetch.mock.calls.every(c=>!c[1]?.method || c[1].method==='GET')).toBe(true);
  });
  it('valid empty contacts 200 is legitimate absence',async()=>{
    env();vi.stubGlobal('fetch',vi.fn(async()=>response({_embedded:{contacts:[]}})));
    expect(await resolveKommoContact(cfg,input)).toEqual({tipo:'sin_candidatos'});
  });
  it('malformed leads 200 fails closed',async()=>{
    vi.stubGlobal('fetch',vi.fn(async()=>response({id:7,_embedded:{}})));
    await expect(getLeadsDeContacto(cfg,7)).rejects.toMatchObject({kind:'invalid_response'});
  });
  it('valid empty leads 200 is legitimate absence',async()=>{
    vi.stubGlobal('fetch',vi.fn(async()=>response({id:7,_embedded:{leads:[]}})));
    expect(await getLeadsDeContacto(cfg,7)).toEqual([]);
  });
  it('bounded timeout aborts and is retryable',async()=>{
    vi.useFakeTimers();
    vi.stubGlobal('fetch',vi.fn((_url,opts)=>new Promise((_resolve,reject)=>opts.signal.addEventListener('abort',()=>reject(new Error('abort'))))));
    const result = kommoFetch(cfg,'/api/v4/leads/7').catch(e=>e);
    await vi.advanceTimersByTimeAsync(KOMMO_TIMEOUT_MS);
    expect(await result).toMatchObject({kind:'timeout',retryable:true});
  });
  for(const status of [429,500,502,504]) it(`${status} remains retryable`,async()=>{
    vi.stubGlobal('fetch',vi.fn(async()=>response({},status)));
    await expect(getLeadWithContacts(cfg,7)).rejects.toMatchObject({status,retryable:true});
  });
  it('real 404 remains a deterministic missing resource',async()=>{
    vi.stubGlobal('fetch',vi.fn(async()=>response({},404)));
    await expect(getLeadWithContacts(cfg,7)).rejects.toMatchObject({status:404,retryable:false});
  });
  it('malformed individual Lead is invalid, not missing',async()=>{
    vi.stubGlobal('fetch',vi.fn(async()=>response({unexpected:true})));
    await expect(getLeadWithContacts(cfg,7)).rejects.toMatchObject({kind:'invalid_response'});
  });
  it('configured DNI Field ID is used for matching and Contact creation',async()=>{
    env();let rows:unknown[]=[];let payload:any;
    vi.stubGlobal('fetch',vi.fn(async(_url,opts={})=>{
      if(opts.method==='POST'){payload=JSON.parse(String(opts.body)); rows=[contact];}
      return response({_embedded:{contacts:rows}});
    }));
    expect(configuredDniField()).toBe(55);
    expect(await findOrCreateContact(cfg,input)).toBe(7);
    expect(payload[0].custom_fields_values.find((f:any)=>f.field_id===55).values[0].value).toBe('QA123456');
    expect(await findOrCreateContact(cfg,input)).toBe(7);
  });
  it('missing DNI configuration never silently uses another ID',async()=>{
    vi.stubGlobal('Deno',{env:{get:()=>undefined}});
    expect(()=>configuredDniField()).toThrow(/no configurado/);
  });
  it('non-normalizable local telephone uses only exact document',async()=>{
    env();const urls:string[]=[];
    vi.stubGlobal('fetch',vi.fn(async(url)=>{urls.push(String(url));return response({_embedded:{contacts:[contact]}});}));
    expect(await resolveKommoContact(cfg,{dni:input.dni,telefono:'1234567'})).toEqual({tipo:'unico',contact_id:7});
    expect(urls).toHaveLength(1);expect(new URL(urls[0]).searchParams.get('query')).toBe(input.dni);
  });
  for(const recovered of [true,false]) it(`Contact POST lost response recovered=${recovered}: exactly one POST`,async()=>{
    env();vi.useFakeTimers();let posts=0;
    vi.stubGlobal('fetch',vi.fn(async(_url,opts={})=>{
      if(opts.method==='POST'){posts++;throw new Error('lost response');}
      return response({_embedded:{contacts:posts && recovered?[contact]:[]}});
    }));
    const result=findOrCreateContact(cfg,input).catch(e=>e);
    await vi.advanceTimersByTimeAsync(1000);
    const value=await result;
    if(recovered) expect(value).toBe(7); else expect(value).toMatchObject({uncertain:true,retryable:true});
    expect(posts).toBe(1);
  });
  it('deterministic 400 Contact POST is not reconciled or repeated',async()=>{
    env();let posts=0;let gets=0;
    vi.stubGlobal('fetch',vi.fn(async(_url,opts={})=>{if(opts.method==='POST'){posts++;return response({},400);}gets++;return response({_embedded:{contacts:[]}});}));
    await expect(findOrCreateContact(cfg,input)).rejects.toMatchObject({status:400});
    expect(posts).toBe(1);expect(gets).toBe(3);
  });
  it('malformed successful POST reconciles and never posts twice',async()=>{
    env();vi.useFakeTimers();let posts=0;
    vi.stubGlobal('fetch',vi.fn(async(_url,opts={})=>{
      if(opts.method==='POST'){posts++;return response({unexpected:true});}
      return response({_embedded:{contacts:posts?[contact]:[]}});
    }));
    const result=findOrCreateContact(cfg,input);await vi.advanceTimersByTimeAsync(1000);
    expect(await result).toBe(7);expect(posts).toBe(1);
  });
});

function casDb(initial:number|null,raced?:number|null){
  let current=initial; const patches:unknown[]=[];
  return { patches, db:{from:()=>{let update=false;const chain:any={
    update:(patch:any)=>{patches.push(patch);update=true;return chain;},eq:()=>chain,is:()=>chain,select:()=>chain,
    maybeSingle:async()=>{if(update){if(raced!==undefined)current=raced;if(current==null){current=7;return {data:{kommo_contact_id:7}};}return {data:null};}return {data:{kommo_contact_id:current}};},
  };return chain;}}};
}
describe('Phase2C Contact CAS',()=>{
  it('null to X succeeds',async()=>{const {db}=casDb(null);await expect(persistContactIdCas(db,'client',7)).resolves.toBeUndefined();});
  it('concurrent X to X reread is idempotent success',async()=>{const {db}=casDb(null,7);await expect(persistContactIdCas(db,'client',7)).resolves.toBeUndefined();});
  it('X to Y conflict never overwrites',async()=>{const {db}=casDb(8);await expect(persistContactIdCas(db,'client',7)).rejects.toThrow(/Conflicto/);});
  it('zero rows and still NULL requires retry',async()=>{const db={from:()=>{const c:any={update:()=>c,eq:()=>c,is:()=>c,select:()=>c,maybeSingle:async()=>({data:null})};return c;}};await expect(persistContactIdCas(db,'client',7)).rejects.toThrow(/confirmar/);});
});

function claimDb(){
  const store=new Map<string,string>();
  const db={from:()=>{let key='',value='',patch:any=null;const c:any={
    insert:async(row:any)=>{if(store.has(row.key))return {error:{code:'23505'}};store.set(row.key,row.value);return {error:null};},
    delete:()=>c,eq:(field:string,v:string)=>{if(field==='key')key=v;else value=v;return c;},
    update:(p:any)=>{patch=p;return c;},select:()=>c,
    maybeSingle:async()=>{if(patch){if(store.get(key)!==value)return {data:null,error:null};store.set(key,patch.value);return {data:{key},error:null};}return {data:store.has(key)?{value:store.get(key)}:null,error:null};},
    then:(resolve:any)=>{if(store.get(key)===value)store.delete(key);return Promise.resolve({error:null}).then(resolve);},
  };return c;}};return {db,store};
}
describe('Phase2C persistent worker exclusion',()=>{
  it('confirmed remote POST followed by persistence failure retains exclusion',async()=>{
    const {db,store}=claimDb();
    await expect(withCrmClaim(db,'client','SAME',async(mark)=>{await mark();throw new Error('CAS unavailable');})).rejects.toThrow('CAS unavailable');
    expect(store.size).toBe(2);
    const second=vi.fn();await expect(withCrmClaim(db,'client','OTHER',second)).rejects.toThrow(/ocupada/);expect(second).not.toHaveBeenCalled();
  });
  it('deterministic 400 POST releases exclusion',async()=>{
    const {db,store}=claimDb();await expect(withCrmClaim(db,'client','SAME',async(mark)=>{await mark();throw Object.assign(new Error('rejected'),{status:400});})).rejects.toThrow('rejected');expect(store.size).toBe(0);
  });
  for(const other of ['SAME','OTHER']) it(`simultaneous client resolutions contract=${other} cannot duplicate creation`,async()=>{
    const {db,store}=claimDb();let release:()=>void=()=>{};let writes=0;
    const first=withCrmClaim(db,'client','SAME',async()=>{writes++;await new Promise<void>(r=>{release=r;});return 7;});
    await vi.waitFor(()=>expect(writes).toBe(1));
    await expect(withCrmClaim(db,'client',other,async()=>{writes++;return 8;})).rejects.toThrow(/ocupada/);
    release();expect(await first).toBe(7);expect(writes).toBe(1);expect(store.size).toBe(0);
  });
  it('ACEPTADO and RECIBI share contract claim even with inconsistent clients',async()=>{
    const {db}=claimDb();let release:()=>void=()=>{};let entered=false;
    const first=withCrmClaim(db,'a','SAME',async()=>{entered=true;return new Promise<void>(r=>{release=r;});});
    await vi.waitFor(()=>expect(entered).toBe(true));
    await expect(withCrmClaim(db,'b','SAME',async()=>7)).rejects.toThrow(/ocupada/);
    release();await first;
  });
  it('uncertain POST retains claim across retries, never permits second POST',async()=>{
    const {db,store}=claimDb();let posts=0;
    await expect(withCrmClaim(db,'client','SAME',async()=>{posts++;throw Object.assign(new Error('uncertain'),{uncertain:true});})).rejects.toThrow('uncertain');
    expect(store.size).toBe(2);
    await expect(withCrmClaim(db,'client','SAME',async()=>{posts++;})).rejects.toThrow(/revisión/);
    expect(posts).toBe(1);
  });
});