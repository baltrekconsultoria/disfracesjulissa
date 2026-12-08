import { test, expect, type Page } from '@playwright/test';
import { pathToFileURL } from 'node:url';
import { resolve } from 'node:path';

const user = { id: '00000000-0000-4000-8000-000000000001', aud: 'authenticated', role: 'authenticated', email: '00000000@disfracesjulissa.app', app_metadata: {}, user_metadata: {}, created_at: '2020-01-01T00:00:00Z' };
const session = { access_token: 'synthetic.token.only', token_type: 'bearer', expires_in: 3600, expires_at: Math.floor(Date.now()/1000)+3600, refresh_token: 'synthetic-refresh', user };

async function mockBackend(page: Page, role = 'admin') {
  await page.route('**/*', async route => {
    const url = new URL(route.request().url());
    if (url.origin === 'http://127.0.0.1:4173') return route.continue();
    if (url.origin !== 'http://127.0.0.1:54321') return route.abort('blockedbyclient');
    const headers = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': 'GET,POST,OPTIONS', 'content-type': 'application/json' };
    if (route.request().method() === 'OPTIONS') return route.fulfill({ status: 204, headers });
    if (url.pathname.includes('/auth/v1/token')) return route.fulfill({ headers, body: JSON.stringify(session) });
    if (url.pathname.endsWith('/auth/v1/user')) return route.fulfill({ headers, body: JSON.stringify(user) });
    if (url.pathname.endsWith('/functions/v1/dashboard-metrics')) return route.fulfill({ headers, body: JSON.stringify({range:{from:'2026-01-01',to:'2026-01-02'},usuarios_activos:{hoy:1,semana:1,mes:1},ultimo_ingreso:[],actividad_por_usuario:[],top_usuarios:[],actividad_por_modulo:[],volumen:{altas:0,bajas:0,movimientos:0,alquileres:0,devoluciones:0,ordenes_lavanderia:0,ordenes_taller:0},hoy:{altas:0,bajas:0,movimientos:0},serie_actividad:[],serie_altas:[],serie_bajas:[],serie_movimientos:[]}) });
    if (url.pathname.endsWith('/user_roles')) return route.fulfill({ headers, body: JSON.stringify({ role }) });
    if (url.pathname.endsWith('/profiles')) return route.fulfill({ headers, body: JSON.stringify({ id: user.id, dni: '00000000', nombre_completo: 'Usuario QA', activo: true }) });
    return route.fulfill({ headers, body: '[]' });
  });
}

async function login(page: Page) {
  await page.goto('/login');
  await page.getByLabel('Número de DNI').fill('00000000');
  await page.getByLabel('Contraseña').fill('synthetic-password');
  await page.getByRole('button', { name: 'Iniciar Sesión' }).click();
  await expect(page).toHaveURL('http://127.0.0.1:4173/');
}

test('login simulado y prototipo en memoria', async ({ page }, info) => {
  await mockBackend(page);
  await login(page);
  await page.goto('/comercial-qa');
  await expect(page.getByRole('heading', { name: 'Clientes y promociones' })).toBeVisible();
  await page.screenshot({ path: info.outputPath('clientes-promociones.png'), fullPage: true });
  await page.getByLabel('Buscar cliente').fill('Bruno');
  await expect(page.getByRole('button', { name: /Bruno/ })).toBeVisible();
  await page.screenshot({ path: info.outputPath('clientes-filtro.png'), fullPage: true });
  await page.getByRole('button', { name: /Bruno/ }).click();
  await page.getByLabel('Cumpleaños DD/MM').fill('29/02');
  await page.getByRole('button', { name: 'Guardar cumpleaños simulado' }).click();
  await expect(page.getByText('Cumpleaños: 29/02')).toBeVisible();
  await page.getByRole('button', { name: 'Registrar aceptación simulada' }).click();
  await expect(page.getByText('Consentimiento simulado: Aceptado')).toBeVisible();
  await page.getByRole('button', { name: 'Revocar simulada' }).click();
  await expect(page.getByText('Consentimiento simulado: No aceptado')).toBeVisible();
  await page.screenshot({ path: info.outputPath('ficha-cumpleanos-consentimiento.png'), fullPage: true });
});

test('navega dashboard y abre asistente de alquiler con backend simulado', async ({ page }, info) => {
  await mockBackend(page);
  await login(page);
  await page.goto('/usabilidad');
  await expect(page.getByRole('heading', { name: 'USABILIDAD DEL APP' })).toBeVisible();
  await page.screenshot({ path: info.outputPath('dashboard.png'), fullPage: true });
  await page.goto('/alquileres');
  await page.getByRole('button', { name: 'Nuevo contrato' }).click();
  await expect(page.getByRole('dialog')).toBeVisible();
  await page.screenshot({ path: info.outputPath('asistente-alquiler.png'), fullPage: true });
});

test('usuario sin rol administrador no entra al módulo', async ({ page }) => {
  await mockBackend(page, 'usuario');
  await login(page);
  await page.goto('/comercial-qa');
  await expect(page).toHaveURL('http://127.0.0.1:4173/');
  await expect(page.getByRole('heading', { name: 'Clientes y promociones' })).toHaveCount(0);
});

test('demostración manual file:// sin backend y con estado efímero', async ({ page }, info) => {
  await page.goto(pathToFileURL(resolve('scripts/demo/comercial-demo.html')).href);
  await page.getByRole('button', { name: 'Entrar a la demostración' }).click();
  await expect(page.getByText(/Ejemplo QA: 10%/)).toBeVisible();
  await page.getByLabel('Segmento de ejemplo').selectOption({ label: 'Nuevo' });
  await expect(page.getByRole('button', { name: /Alba/ })).toHaveCount(0);
  await page.getByLabel('Segmento de ejemplo').selectOption({ label: 'Todos' });
  await page.getByLabel('Buscar cliente').fill('Bruno');
  await page.getByRole('button', { name: /Bruno/ }).click();
  await page.getByLabel('Cumpleaños DD/MM').fill('31/02');
  await page.getByRole('button', { name: 'Guardar cumpleaños simulado' }).click();
  await expect(page.getByRole('alert')).toHaveText('Ingrese una fecha válida DD/MM');
  await page.getByLabel('Cumpleaños DD/MM').fill('29/02');
  await page.getByRole('button', { name: 'Guardar cumpleaños simulado' }).click();
  await expect(page.getByText('Cumpleaños: 29/02')).toBeVisible();
  await page.getByRole('button', { name: 'Registrar aceptación simulada' }).click();
  await expect(page.getByText('Consentimiento simulado: Aceptado')).toBeVisible();
  await page.getByRole('button', { name: 'Revocar simulada' }).click();
  await expect(page.getByText('Consentimiento simulado: No aceptado')).toBeVisible();
  await page.screenshot({ path: info.outputPath('demostracion-manual.png'), fullPage: true });
  await page.getByRole('button', { name: 'Salir y borrar los cambios' }).click();
  await page.getByRole('button', { name: 'Entrar a la demostración' }).click();
  await page.getByRole('button', { name: /Bruno/ }).click();
  await expect(page.getByText('Cumpleaños: Sin registrar')).toBeVisible();
});
