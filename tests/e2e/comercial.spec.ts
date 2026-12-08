import { test, expect, type Page } from '@playwright/test';
const user={id:'00000000-0000-4000-8000-000000000001',aud:'authenticated',role:'authenticated',email:'00000000@example.invalid',app_metadata:{},user_metadata:{},created_at:'2020-01-01T00:00:00Z'};
const session={access_token:'synthetic.token.only',token_type:'bearer',expires_in:3600,expires_at:Math.floor(Date.now()/1000)+3600,refresh_token:'synthetic-refresh',user};
async function mockBackend(page:Page,role='admin'){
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
  else if(u.pathname.endsWith('/clientes'))body=[{id:'00000000-0000-4000-8000-000000000013',nombre:'Cliente ficticio QA',dni:null,activo:true}];
  else if(u.pathname.endsWith('/cliente_cumpleanos'))body=saved?{dia:29,mes:2,revision:1,actualizado_at:'2026-12-01T00:00:00Z'}:null;
  else if(u.pathname.endsWith('/rpc/guardar_cumpleanos_revision')){saved=true;body={ok:true,revision:1};}
  else if(u.pathname.endsWith('/rpc/metricas_comerciales_2a'))body=[{contratos_validos:0,primera_operacion:null,ultima_operacion:null,dias_desde_ultima:null,frecuencia_anual:0,importe_contractual:0,importe_pagado:0,contratos_con_importe_incierto:0}];
  return route.fulfill({headers,body:JSON.stringify(body)});
 });
}
async function login(page:Page){await page.goto('/login');await page.getByLabel('Número de DNI').fill('00000000');await page.getByLabel('Contraseña').fill('synthetic-password');await page.getByRole('button',{name:'Iniciar Sesión'}).click();await expect(page).toHaveURL('http://127.0.0.1:4173/');await expect(page.getByRole('heading',{name:'Inventario de Disfraces'})).toBeVisible();await page.waitForLoadState('networkidle');}
test('consulta ficha y guarda cumpleaños contra API simulada',async({page},info)=>{await mockBackend(page);await login(page);await page.goto('/clientes-comercial');await page.getByLabel('Buscar cliente por nombre').fill('QA');await Promise.all([page.waitForResponse(r=>r.url().includes('/rest/v1/clientes?')&&r.url().includes('nombre=ilike.')),page.getByRole('button',{name:'Buscar',exact:true}).click()]);await Promise.all([page.waitForResponse(r=>r.url().includes('/rest/v1/clientes?')&&r.url().includes('activo=eq.true')),page.getByLabel('Estado').selectOption('activos')]);await page.getByRole('button',{name:'Cliente ficticio QA'}).click();await expect(page.getByText('Cumpleaños: Sin registrar')).toBeVisible();await page.getByLabel('Cumpleaños DD/MM').fill('29/02');await page.getByRole('button',{name:'Guardar cumpleaños'}).click();await expect(page.getByText('Cumpleaños: 29/02')).toBeVisible();await expect(page.getByText(/Contratos válidos: 0/)).toBeVisible();await page.screenshot({path:info.outputPath('ficha-comercial.png'),fullPage:true});});
test('usuario sin permiso administrador no accede',async({page})=>{await mockBackend(page,'usuario');await login(page);await page.goto('/clientes-comercial');await expect(page).toHaveURL('http://127.0.0.1:4173/');});
test('conflicto de revisión exige volver a consultar',async({page})=>{await mockBackend(page);await page.route('**/rpc/guardar_cumpleanos_revision',async route=>{const headers={'access-control-allow-origin':'*','access-control-allow-headers':'*','access-control-allow-methods':'POST,OPTIONS','content-type':'application/json'};if(route.request().method()==='OPTIONS')return route.fulfill({status:204,headers});return route.fulfill({headers,body:JSON.stringify({ok:false,code:'conflict'})});});await login(page);await page.goto('/clientes-comercial');await page.getByRole('button',{name:'Cliente ficticio QA'}).click();await expect(page.getByText('Cumpleaños: Sin registrar')).toBeVisible();await page.getByLabel('Cumpleaños DD/MM').fill('29/02');await page.getByRole('button',{name:'Guardar cumpleaños'}).click();await expect(page.getByRole('alert')).toContainText('conflicto de revisión');await expect(page.getByRole('button',{name:'Guardar cumpleaños'})).toBeDisabled();await page.getByRole('button',{name:'Actualizar ficha'}).click();await expect(page.getByRole('button',{name:'Guardar cumpleaños'})).toBeEnabled();});
