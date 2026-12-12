import {afterEach,beforeEach,describe,expect,it,vi} from 'vitest';
import {render,screen,fireEvent,waitFor,cleanup} from '@testing-library/react';
import {QueryClient,QueryClientProvider} from '@tanstack/react-query';
import VentanaQaPanel from '@/components/comercial/VentanaQaPanel';
const fixtures=vi.hoisted(()=>({estado:{id:'window',estado_actual:'abierta',habilitada:true,puede_abrir:false,expira_at:'2035-12-12T08:00:00Z',bloqueo_procesamiento:false},enviar:vi.fn(),abrir:vi.fn(),revisar:vi.fn()}));
vi.mock('@/lib/comercial/ventanaQa',async()=>{
 const actual=await vi.importActual<typeof import('@/lib/comercial/ventanaQa')>('@/lib/comercial/ventanaQa');
 return {...actual,consultarVentana:vi.fn(async()=>({...fixtures.estado})),recursosVentana:vi.fn(async()=>({ok:true,codigo:'RECURSOS_VERIFICADOS'})),enviarVentana:fixtures.enviar,abrirVentana:fixtures.abrir,revisarFallo:fixtures.revisar};
});
function mount(){const client=new QueryClient({defaultOptions:{queries:{retry:false,gcTime:0}}});return render(<QueryClientProvider client={client}><VentanaQaPanel id="3f2629f3-02ff-409a-9580-865785a4929c" revision={1}/></QueryClientProvider>);}
afterEach(cleanup);
beforeEach(()=>{vi.clearAllMocks();fixtures.estado={id:'window',estado_actual:'abierta',habilitada:true,puede_abrir:false,expira_at:'2035-12-12T08:00:00Z',bloqueo_procesamiento:false};});
describe('QA processing failure blocks repeat requests',()=>{
 it('HTTP 503 blocks a second request, refresh and a new page session',async()=>{
  fixtures.enviar.mockImplementation(async()=>{fixtures.estado={...fixtures.estado,bloqueo_procesamiento:true,habilitada:false};return {codigo:'SQL_42501',fase:'fallo_antes_consumo',bloqueado:true};});
  const view=mount();const send=await screen.findByRole('button',{name:'Envío controlado QA'});
  await waitFor(()=>expect(send).toBeEnabled());fireEvent.click(send);
  fireEvent.click(screen.getByRole('checkbox'));
  fireEvent.click(screen.getByRole('button',{name:'Solicitar envío'}));
  await waitFor(()=>expect(fixtures.enviar).toHaveBeenCalledTimes(1));
  await waitFor(()=>expect(send).toBeDisabled());
  fireEvent.click(screen.getByRole('button',{name:'Actualizar verificación QA'}));
  await waitFor(()=>expect(send).toBeDisabled());
  view.unmount();mount();
  await waitFor(()=>expect(screen.getByRole('button',{name:'Envío controlado QA'})).toBeDisabled());
  expect(fixtures.enviar).toHaveBeenCalledTimes(1);expect(fixtures.abrir).not.toHaveBeenCalled();
 });
 it('an uncertain result does not authorize another request before polling completes',async()=>{
  fixtures.enviar.mockResolvedValue({estado:'incierto',fase:'incierto',codigo:'TIMEOUT',bloqueado:true});
  mount();const send=await screen.findByRole('button',{name:'Envío controlado QA'});
  await waitFor(()=>expect(send).toBeEnabled());fireEvent.click(send);fireEvent.click(screen.getByRole('checkbox'));fireEvent.click(screen.getByRole('button',{name:'Solicitar envío'}));
  await waitFor(()=>expect(fixtures.enviar).toHaveBeenCalledTimes(1));await waitFor(()=>expect(send).toBeDisabled());
  fireEvent.click(screen.getByRole('button',{name:'Actualizar verificación QA'}));await waitFor(()=>expect(send).toBeDisabled());expect(fixtures.enviar).toHaveBeenCalledTimes(1);
 });
});
