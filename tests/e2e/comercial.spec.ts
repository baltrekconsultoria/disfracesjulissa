import { test, expect, type Page } from '@playwright/test';
const user={id:'00000000-0000-4000-8000-000000000001',aud:'authenticated',role:'authenticated',email:'00000000@example.invalid',app_metadata:{},user_metadata:{},created_at:'2020-01-01T00:00:00Z'};
const session={access_token:'synthetic.token.only',token_type:'bearer',expires_in:3600,expires_at:Math.floor(Date.now()/1000)+3600,refresh_token:'synthetic-refresh',user};
async function mockBackend(page:Page,role='admin',multiple=false){
 let saved=false;
 await page.route('**/*',async route=>{
  const u=new URL(route.request().url());if(u.origin==='http://127.0.0.1:4173')return route.continue();if(u.origin!=='http://127.0.0.1:54321')return route.abort('blockedbyclient');
  const headers={'access-control-allow-origin':'*','access-control-allow-headers':'*','access-control-allow-methods':'GET,POST,OPTIONS','content-type':'application/json'};
  if(route.request().method()==='OPTIONS')return route.fulfill({status:204,headers});
  let body:unknown=[];
  if(u.pathname.includes('/auth/v1/token'))body=session;
  else if(u.pathname.endsWith('/auth/v1/user'))body=user;
  else if(u.pathname.endsWith('/user_roles'))body={role};
  else if(u.pathname.endsWith('/profiles'))body={id:user.id,dni:'00000000',nombre_completo:'Usuario QA',activo:true};
  else if(u.pathname.endsWith('/user_permissions'))body=[{permission_id:'qa-read-inventory',permissions:{module:'inventario',action:'read'}}];
  else if(u.pathname.endsWith('/functions/v1/dashboard-metrics'))body={range:{from:'2026-01-01',to:'2026-01-02'},usuarios_activos:{hoy:1,semana:1,mes:1},ultimo_ingreso:[],actividad_por_usuario:[],top_usuarios:[{nombre:'Usuario QA',total:2}],actividad_por_modulo:[],volumen:{altas:0,bajas:0,movimientos:0,alquileres:0,devoluciones:0,ordenes_lavanderia:0,ordenes_taller:0},hoy:{altas:0,bajas:0,movimientos:0},serie_actividad:[{fecha:'2026-01-01',total:2}],serie_altas:[],serie_bajas:[],serie_movimientos:[]};
  else if(u.pathname.endsWith('/clientes')){const offset=Number(u.searchParams.get('offset')??0);body=multiple?Array.from({length:offset===0?26:1},(_,i)=>({id:`qa-${offset+i}`,nombre:offset+i===0?'Cliente ficticio QA':`Cliente ficticio ${String(offset+i).padStart(2,'0')}`,activo:true})):[{id:'00000000-0000-4000-8000-000000000013',nombre:'Cliente ficticio QA',dni:null,activo:true}];}
  else if(multiple&&u.pathname.endsWith('/contratos')){const offset=Number(u.searchParams.get('offset')??0);body=Array.from({length:offset===0?26:1},(_,i)=>({numero_contrato:`QA-${offset+i}`,created_at:'2026-01-01T00:00:00Z'}));}
  else if(multiple&&u.pathname.endsWith('/alquileres')){const offset=Number(u.searchParams.get('offset')??0);body=Array.from({length:offset===0?26:1},(_,i)=>({id:`a-${offset+i}`,numero_contrato:`QA-${offset+i}`,estado:'activo'}));}
  else if(u.pathname.endsWith('/cliente_cumpleanos'))body=saved?{dia:29,mes:2,revision:1,actualizado_at:'2026-12-01T00:00:00Z'}:null;
  else if(u.pathname.endsWith('/rpc/guardar_cumpleanos_revision')){saved=true;body={ok:true,revision:1};}
  else if(u.pathname.endsWith('/rpc/metricas_comerciales_2a'))body=[{contratos_validos:0,primera_operacion:null,ultima_operacion:null,dias_desde_ultima:null,frecuencia_anual:0,importe_contractual:'9007199254740993.01',importe_pagado:'0.10',contratos_con_importe_incierto:0}];
  return route.fulfill({headers,body:JSON.stringify(body)});
 });
}
async function login(page:Page){await page.goto('/login');await page.getByLabel('Número de DNI').fill('00000000');await page.getByLabel('Contraseña').fill('synthetic-password');await page.getByRole('button',{name:'Iniciar Sesión'}).click();await expect(page).toHaveURL('http://127.0.0.1:4173/');await expect(page.getByRole('heading',{name:'Inventario de Disfraces'})).toBeVisible();await page.waitForLoadState('networkidle');}
test('consulta ficha y guarda cumpleaños contra API simulada',async({page},info)=>{await mockBackend(page);await login(page);await page.goto('/clientes-comercial');await page.getByLabel('Buscar cliente').fill('QA');await Promise.all([page.waitForResponse(r=>r.url().includes('/rest/v1/clientes?')&&r.url().includes('nombre=ilike.')),page.getByRole('button',{name:'Buscar',exact:true}).click()]);await Promise.all([page.waitForResponse(r=>r.url().includes('/rest/v1/clientes?')&&r.url().includes('activo=eq.true')),page.getByLabel('Estado').selectOption('activos')]);await page.getByRole('button',{name:'Cliente ficticio QA'}).click();await expect(page.locator('dt').filter({hasText:'Cumpleaños (DD/MM)'}).locator('..').locator('dd')).toHaveText('Sin registrar');await page.getByLabel('Registrar o cambiar cumpleaños').fill('29/02');await page.getByRole('button',{name:'Guardar cumpleaños'}).click();await expect(page.locator('dt').filter({hasText:'Cumpleaños (DD/MM)'}).locator('..').locator('dd')).toHaveText('29/02');await expect(page.getByText('Contratos registrados',{exact:true}).locator('..')).toContainText('0');await expect(page.getByText(/S\/ 9,007,199,254,740,993.01/)).toBeVisible();await page.screenshot({path:info.outputPath('ficha-comercial.png'),fullPage:true});});
test('usuario sin permiso administrador no accede',async({page})=>{await mockBackend(page,'usuario');await login(page);await page.goto('/clientes-comercial');await expect(page).toHaveURL('http://127.0.0.1:4173/');});
test('conflicto de revisión exige volver a consultar',async({page})=>{await mockBackend(page);await page.route('**/rpc/guardar_cumpleanos_revision',async route=>{const headers={'access-control-allow-origin':'*','access-control-allow-headers':'*','access-control-allow-methods':'POST,OPTIONS','content-type':'application/json'};if(route.request().method()==='OPTIONS')return route.fulfill({status:204,headers});return route.fulfill({headers,body:JSON.stringify({ok:false,code:'conflict'})});});await login(page);await page.goto('/clientes-comercial');await page.getByRole('button',{name:'Cliente ficticio QA'}).click();await expect(page.locator('dt').filter({hasText:'Cumpleaños (DD/MM)'}).locator('..').locator('dd')).toHaveText('Sin registrar');await page.getByLabel('Registrar o cambiar cumpleaños').fill('29/02');await page.getByRole('button',{name:'Guardar cumpleaños'}).click();await expect(page.getByRole('alert')).toContainText('conflicto de revisión');await expect(page.getByRole('button',{name:'Guardar cumpleaños'})).toBeDisabled();await page.getByRole('button',{name:'Actualizar ficha'}).click();await expect(page.getByRole('button',{name:'Guardar cumpleaños'})).toBeEnabled();});
test('dashboard muestra gráfico y abre asistente con servicios simulados',async({page},info)=>{await mockBackend(page);await login(page);await page.goto('/usabilidad');await expect(page.getByRole('heading',{name:'USABILIDAD DEL APP'})).toBeVisible();await expect(page.locator('svg.recharts-surface').first()).toBeVisible();await page.screenshot({path:info.outputPath('dashboard-qa.png'),fullPage:true});await page.goto('/alquileres');await page.getByRole('button',{name:'Nuevo contrato'}).click();await expect(page.getByRole('dialog')).toBeVisible();await page.screenshot({path:info.outputPath('asistente-qa.png'),fullPage:true});});
test('paginación, búsqueda por documento y bloqueo al guardar',async({page})=>{
 await mockBackend(page,'admin',true);await login(page);await page.goto('/clientes-comercial');
 await expect(page.getByRole('button',{name:'Cliente ficticio 24'})).toBeVisible();
 await page.getByRole('button',{name:'Siguiente',exact:true}).click();
 await expect(page.getByRole('button',{name:'Cliente ficticio 25'})).toBeVisible();
 await page.getByRole('button',{name:'Anterior',exact:true}).click();
 await page.getByLabel('Buscar por').selectOption('dni');await page.getByLabel('Buscar cliente').fill('00000000');
 await Promise.all([page.waitForResponse(r=>r.url().includes('dni=eq.00000000')),page.getByRole('button',{name:'Buscar',exact:true}).click()]);
 await page.getByLabel('Buscar por').selectOption('telefono');await page.getByLabel('Buscar cliente').fill('+51900000001');
 await Promise.all([page.waitForResponse(r=>(new URL(r.url()).searchParams.get('telefono')??'').startsWith('in.')&&(new URL(r.url()).searchParams.get('telefono')??'').includes('900000001')),page.getByRole('button',{name:'Buscar',exact:true}).click()]);
 await page.getByRole('button',{name:'Cliente ficticio QA'}).click();await expect(page.locator('dt').filter({hasText:'Cumpleaños (DD/MM)'}).locator('..').locator('dd')).toHaveText('Sin registrar');
 await page.getByRole('button',{name:'Cliente ficticio QA'}).click();await expect(page.locator('dt').filter({hasText:'Cumpleaños (DD/MM)'}).locator('..').locator('dd')).toHaveText('Sin registrar');
 const contracts=page.getByRole('heading',{name:'Contratos',exact:true}).locator('..');
 const rentals=page.getByRole('heading',{name:'Alquileres',exact:true}).locator('..');
 await contracts.getByRole('button',{name:'Siguiente'}).click();await expect(contracts.getByText('QA-25', {exact:false})).toBeVisible();
 await rentals.getByRole('button',{name:'Siguiente'}).click();await expect(rentals.getByText(/QA-25/)).toBeVisible();
 let release!:()=>void;const gate=new Promise<void>(r=>{release=r});
 await page.route('**/rpc/guardar_cumpleanos_revision',async route=>{const headers={'access-control-allow-origin':'*','access-control-allow-headers':'*','access-control-allow-methods':'POST,OPTIONS','content-type':'application/json'};if(route.request().method()==='OPTIONS')return route.fulfill({status:204,headers});await gate;return route.fulfill({headers,body:JSON.stringify({ok:true,revision:1})});});
 try {await page.getByLabel('Registrar o cambiar cumpleaños').fill('29/02');await page.getByRole('button',{name:'Guardar cumpleaños'}).click();await expect(page.getByRole('button',{name:'Guardando…'})).toBeDisabled();await expect(page.getByRole('button',{name:'Cliente ficticio 01'})).toBeDisabled();await expect(page.getByLabel('Estado')).toBeDisabled();} finally {release();}
 await expect(page.getByRole('button',{name:'Cliente ficticio 01'})).toBeEnabled();
});
