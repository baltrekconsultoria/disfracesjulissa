import { beforeEach, afterEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';

const mocks = vi.hoisted(() => ({ invoke: vi.fn(), update: vi.fn(), create: vi.fn(), pdf: vi.fn(), send: vi.fn() }));
const cliente = { id: 'cli-qa', nombre: 'CLIENTE QA', dni: 'QA123456', telefono: '912345678', direccion: 'QA',
  activo: true, email: null, notas: null, created_at: '', updated_at: '', acepta_datos_personales_at: '2026-10-20T12:00:00Z' };
vi.mock('@/hooks/useAuth', () => ({ useAuth: () => ({ profile: { id: 'staff', almacen_operativo_id: 'store' } }) }));
vi.mock('@/hooks/useUbicaciones', () => ({ useUbicaciones: () => ({ data: [{ id: 'store', nombre: 'QA' }] }) }));
vi.mock('@/hooks/useParametros', () => ({ useParametroNumero: () => ({ valor: 1 }) }));
vi.mock('@/hooks/useDisfraces', () => ({ usePiezas: () => ({ data: [] }) }));
vi.mock('@/hooks/useAlquileres', () => ({ useCreateAlquilerGrupo: () => ({ mutateAsync: mocks.create, isPending: false }),
  useGenerarContrato: () => ({}), useFirmarRecibi: () => ({mutateAsync:vi.fn(async()=>({}))}) }));
vi.mock('@/components/alquileres/ContractPDF', () => ({ generarContratoPDFFromAlquileres: mocks.pdf, generarContratoPDFByNumero: mocks.pdf }));
vi.mock('@/lib/kommoContrato', () => ({ dispararEnvioKommo: mocks.send }));
vi.mock('@/hooks/useAlquilerDraft', () => ({ readAlquilerDraft: () => null, saveAlquilerDraft: vi.fn(), clearAlquilerDraft: vi.fn(),
  validateDraftAgainstServer: vi.fn(), readScopedDraft: () => null, saveScopedDraft: vi.fn(), clearScopedDraft: vi.fn() }));
vi.mock('@/components/alquileres/DisfrazPicker', () => ({ default: ({ onSelect }: any) => <button onClick={() => onSelect({
  id: 'disfraz', sku: 'DJ-QA', nombre: 'QA', talla: 'M', almacen_id: 'store', almacen_nombre: 'QA', requiere_traslado: false, precio_alquiler: 10,
})}>Seleccionar disfraz QA</button> }));
vi.mock('@/components/alquileres/ClientePicker', () => ({ default: ({ onSelect }: any) => <button onClick={() => onSelect(cliente)}>Seleccionar cliente QA</button> }));
vi.mock('@/components/alquileres/ClienteEditDialog', () => ({ default: () => null }));
vi.mock('@/components/alquileres/FirmaClienteDialog', () => ({ default: ({open,onConfirm}:any) => open ? <button onClick={()=>onConfirm('mock-signature')}>Confirmar firma QA</button> : null }));
vi.mock('@/components/alquileres/EntregaInmediataDialog', () => ({ default: ({open,onConfirm}:any) => open ? <button onClick={()=>onConfirm({firmaAceptado:'mock-signature',recibi:{}})}>Confirmar entrega QA</button> : null }));
vi.mock('@/integrations/supabase/client', () => ({ supabase: { auth:{getUser:async()=>({data:{user:{id:'staff'}}})}, functions: { invoke: mocks.invoke }, from: () => {
  const chain: any = { update: mocks.update, eq: () => chain, is: () => chain, select: () => chain, in:()=>chain,then:(resolve:any)=>Promise.resolve({data:null,error:null}).then(resolve),
    maybeSingle: async () => ({ data: { kommo_contact_id: 7 }, error: null }) };
  mocks.update.mockImplementation(() => chain); return chain;
} } }));
import AlquilerWizard from '@/components/alquileres/AlquilerWizard';
import {parseLeadIdParam} from '@/lib/kommoLead';

async function openCustomer(initialKommoLeadId?:number) {
  render(<QueryClientProvider client={new QueryClient()}><AlquilerWizard open onClose={vi.fn()} initialKommoLeadId={initialKommoLeadId} /></QueryClientProvider>);
  fireEvent.click(screen.getByRole('button', { name: 'Seleccionar disfraz QA' }));
  fireEvent.click(screen.getByRole('button', { name: /Continuar con cliente/ }));
  fireEvent.click(screen.getByRole('button', { name: 'Seleccionar cliente QA' }));
}
const candidate = (id: number) => ({ lead_id: id, lead_nombre: `QA ${id}`, status_id: 5 });
const verification = (id: number) => ({ success: true, valid: true, lead_id: id, contact_id: 7, pipeline_id: 100, status_id: 5 });
describe('Fase 2B wizard integration with local mocks', () => {
  beforeEach(() => { cleanup(); vi.clearAllMocks(); mocks.create.mockResolvedValue({numero_contrato:'QA-MOCK',rows:[{id:'row',disfraz_id:'disfraz'}]}); Element.prototype.scrollIntoView = vi.fn(); });
  afterEach(cleanup);
  it('W1 no contact: searches identifiers but creates nothing and does not request manual Lead', async () => {
    mocks.invoke.mockResolvedValue({ data: { success: true, contacto: { tipo: 'sin_candidatos' }, candidatos: [] } });
    await openCustomer();
    await waitFor(() => expect(mocks.invoke).toHaveBeenCalledWith('kommo-validate-lead', { body: { dni: cliente.dni, telefono: cliente.telefono } }));
    expect(screen.queryByLabelText('Lead ID de Kommo')).toBeNull();
    expect(mocks.update).not.toHaveBeenCalled(); expect(mocks.create).not.toHaveBeenCalled(); expect(mocks.send).not.toHaveBeenCalled();
  });
  it('W2 unique contact and Lead: only contact ID persists and exact Lead auto-verifies', async () => {
    mocks.invoke.mockImplementation(async (_name, { body }) => ({ data: body.lead_id ? verification(body.lead_id) :
      { success: true, contacto: { tipo: 'unico', contact_id: 7 }, candidatos: [candidate(1)] } }));
    await openCustomer();
    await waitFor(() => expect(mocks.invoke).toHaveBeenCalledWith('kommo-validate-lead', { body: { lead_id: 1, contact_id: 7, dni: cliente.dni, telefono: cliente.telefono } }));
    await waitFor(() => expect(screen.getByText('✓ Lead Kommo vinculado')).toBeTruthy());
    expect(mocks.update).toHaveBeenCalledTimes(1); expect(mocks.update).toHaveBeenCalledWith({ kommo_contact_id: 7 });
    expect(mocks.create).not.toHaveBeenCalled(); expect(mocks.pdf).not.toHaveBeenCalled();
  });
  it('W3/W4 two Leads: no auto verification, explicit choice verified before proceeding', async () => {
    mocks.invoke.mockImplementation(async (_name, { body }) => ({ data: body.lead_id ? verification(body.lead_id) :
      { success: true, contacto: { tipo: 'unico', contact_id: 7 }, candidatos: [candidate(1), candidate(2)] } }));
    await openCustomer();
    await waitFor(() => expect(screen.getByRole('button', { name: '#2 · QA 2' })).toBeTruthy());
    expect(mocks.invoke.mock.calls.some((call) => call[1].body.lead_id)).toBe(false);
    fireEvent.click(screen.getByRole('button', { name: 'Continuar →' }));
    expect(screen.getByRole('button', { name: 'Siguiente' })).toBeDisabled();
    fireEvent.click(screen.getByRole('button', { name: 'Atrás' }));
    fireEvent.click(screen.getByRole('button', { name: '#2 · QA 2' }));
    await waitFor(() => expect(screen.getByText('✓ Lead Kommo vinculado')).toBeTruthy());
    fireEvent.click(screen.getByRole('button', { name: 'Continuar →' }));
    const dates = document.querySelectorAll('input[type="date"]');
    fireEvent.change(dates[0], { target: { value: '2026-10-26' } }); fireEvent.change(dates[1], { target: { value: '2026-10-27' } });
    fireEvent.click(screen.getByRole('combobox')); fireEvent.click(await screen.findByRole('option', { name: 'EFECTIVO' }));
    fireEvent.click(screen.getByRole('radio', { name: /Sede Breña/ }));
    expect(screen.getByRole('button', { name: 'Siguiente' })).toBeEnabled();
    fireEvent.click(screen.getByRole('button', { name: 'Siguiente' }));
    fireEvent.click(screen.getByRole('checkbox', { name: 'Confirmé nombre y DNI con el documento del cliente' }));
    expect(screen.getByRole('button', { name: 'Generar contrato y entregar' })).toBeEnabled();
    fireEvent.click(screen.getByRole('button', { name: 'Atrás' }));
    fireEvent.click(screen.getByRole('button', { name: 'Atrás' }));
    fireEvent.click(screen.getByRole('button', { name: 'Cliente local' }));
    fireEvent.click(screen.getByRole('button', { name: 'Continuar →' }));
    expect(screen.getByRole('button', { name: 'Siguiente' })).toBeDisabled();
    expect(mocks.create).not.toHaveBeenCalled();
  });
  it('unique detected Lead cannot be discarded by switching to local',async()=>{
    mocks.invoke.mockImplementation(async(_name,{body})=>({data:body.lead_id?verification(body.lead_id):{success:true,contacto:{tipo:'unico',contact_id:7},candidatos:[candidate(1)]}}));
    await openCustomer(); await screen.findByText('✓ Lead Kommo vinculado');
    fireEvent.click(screen.getByRole('button',{name:'Cliente local'}));
    fireEvent.click(screen.getByRole('button',{name:'Continuar →'}));
    expect(screen.getByRole('button',{name:'Siguiente'})).toBeDisabled();
    fireEvent.click(screen.getByRole('button',{name:'Siguiente'}));
    expect(mocks.create).not.toHaveBeenCalled();
  });
  it('selected multiple Lead executes final creation with that exact Lead',async()=>{
    mocks.invoke.mockImplementation(async(_name,{body})=>({data:body.lead_id?verification(body.lead_id):{success:true,contacto:{tipo:'unico',contact_id:7},candidatos:[candidate(1),candidate(2)]}}));
    await openCustomer(); fireEvent.click(await screen.findByRole('button',{name:'#2 · QA 2'}));
    await screen.findByText('✓ Lead Kommo vinculado'); await completeFinalAction();
    await waitFor(()=>expect(mocks.create).toHaveBeenCalledWith(expect.objectContaining({cliente_id:cliente.id,kommo_lead_id:2})));
  });
  it('URL Lead choice survives detection through final payload',async()=>{
    mocks.invoke.mockImplementation(async(_name,{body})=>({data:body.lead_id?verification(body.lead_id):{success:true,contacto:{tipo:'unico',contact_id:7},candidatos:[candidate(1),candidate(2)]}}));
    const url=new URL('http://localhost/alquileres?lead_id=2');const parsed=parseLeadIdParam(url.searchParams.get('lead_id'));
    if(!parsed.ok)throw new Error('URL QA Lead must parse');
    await openCustomer(parsed.leadId); await screen.findByText('✓ Lead Kommo vinculado');
    await completeFinalAction(); await waitFor(()=>expect(mocks.create).toHaveBeenCalledWith(expect.objectContaining({kommo_lead_id:2})));
    expect(mocks.invoke.mock.calls.filter(c=>c[1].body.lead_id).every(c=>c[1].body.lead_id===2)).toBe(true);
  });
  it('URL incompatible identity blocks final creation',async()=>{
    mocks.invoke.mockImplementation(async(_name,{body})=>({data:body.lead_id?{success:true,valid:false,reason:'identity_conflict',message:'identity conflict'}:{success:true,contacto:{tipo:'unico',contact_id:7},candidatos:[candidate(1),candidate(2)]}}));
    await openCustomer(2); await screen.findByText('identity conflict');
    expect(screen.getByRole('button',{name:'Continuar →'})).toBeDisabled(); expect(mocks.create).not.toHaveBeenCalled();
  });
  it('W5 conflicting identity never persists or automatically links', async () => {
    mocks.invoke.mockResolvedValue({ data: { success: true, contacto: { tipo: 'conflicto', candidatos: [7, 8] }, candidatos: [] } });
    await openCustomer();
    await waitFor(() => expect(mocks.invoke).toHaveBeenCalledTimes(1));
    expect(mocks.update).not.toHaveBeenCalled(); expect(mocks.create).not.toHaveBeenCalled();
  });
  it('W6 failed lookup preserves entered customer and retry repeats exact identifiers', async () => {
    mocks.invoke.mockRejectedValue(new Error('timeout'));
    await openCustomer();
    fireEvent.click(await screen.findByRole('button', { name: 'Reintentar' }));
    await waitFor(() => expect(mocks.invoke).toHaveBeenCalledTimes(2));
    expect(mocks.invoke.mock.calls[1][1].body).toEqual({ dni: cliente.dni, telefono: cliente.telefono });
    expect(screen.getByText(cliente.nombre)).toBeTruthy(); expect(mocks.update).not.toHaveBeenCalled();
  });
  it('out-of-order verification response cannot restore a superseded Lead', async () => {
    let resolveOld: (value: any) => void = () => {};
    mocks.invoke.mockImplementation(async (_name, { body }) => {
      if (body.lead_id === 1) return new Promise((resolve) => { resolveOld = resolve; });
      return { data: body.lead_id ? verification(body.lead_id) : { success: true, contacto: { tipo: 'unico', contact_id: 7 }, candidatos: [candidate(1), candidate(2)] } };
    });
    await openCustomer();
    fireEvent.click(await screen.findByRole('button', { name: '#1 · QA 1' }));
    await waitFor(() => expect(mocks.invoke.mock.calls.some((call) => call[1].body.lead_id === 1)).toBe(true));
    fireEvent.click(screen.getByRole('button', { name: '#2 · QA 2' }));
    await screen.findByText('✓ Lead Kommo vinculado');
    await act(async () => { resolveOld({ data: verification(1) }); });
    await waitFor(() => expect(screen.getByText('Lead #2')).toBeTruthy());
    expect(screen.queryByText('Lead #1')).toBeNull();
  });
});
async function completeFinalAction(){
 fireEvent.click(screen.getByRole('button',{name:'Continuar →'}));
 const dates=document.querySelectorAll('input[type="date"]');
 fireEvent.change(dates[0],{target:{value:'2026-10-26'}});fireEvent.change(dates[1],{target:{value:'2026-10-27'}});
 fireEvent.click(screen.getByRole('combobox'));fireEvent.click(await screen.findByRole('option',{name:'EFECTIVO'}));
 fireEvent.click(screen.getByRole('radio',{name:/Sede Breña/}));
 fireEvent.click(screen.getByRole('button',{name:'Siguiente'}));
 fireEvent.click(screen.getByRole('checkbox',{name:'Confirmé nombre y DNI con el documento del cliente'}));
 await waitFor(()=>expect(screen.getByRole('checkbox',{name:'Confirmé nombre y DNI con el documento del cliente'})).toBeChecked());
 await waitFor(()=>expect(screen.getByRole('button',{name:'Generar contrato y entregar'})).toBeEnabled());
 await act(async()=>{fireEvent.click(screen.getByRole('button',{name:'Generar contrato y entregar'}));});
 fireEvent.click(await screen.findByRole('button',{name:'Confirmar entrega QA',hidden:true}));
}
