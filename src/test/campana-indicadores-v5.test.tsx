import { afterEach, expect, it, vi } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import CampanaCicloPanel from '@/components/comercial/CampanaCicloPanel';

const mocks=vi.hoisted(() => ({ indicadores:vi.fn(), envio:vi.fn() }));
vi.mock('@/lib/comercial/campanasCiclo',async () => {
 const actual=await vi.importActual<typeof import('@/lib/comercial/campanasCiclo')>('@/lib/comercial/campanasCiclo');
 return {...actual, cicloCampanas:{...actual.cicloCampanas,indicadores:mocks.indicadores,envioQA:mocks.envio,estadoEjecucion:async()=>({envio_habilitado:false,frecuencia_dias:30,estado:'finalizada',trabajador_activo:false,pendientes:0,exclusiones:{}})},accionesDisponibles:()=>[]};
});
vi.mock('@/lib/comercial/campanasCartera',async () => {
 const actual=await vi.importActual<typeof import('@/lib/comercial/campanasCartera')>('@/lib/comercial/campanasCartera');
 return {...actual, consultarCartera:async()=>({clasificacion:[],cumpleanos:[],consentimientos:[],telefonos:[],bajas:[]})};
});
vi.mock('@/integrations/supabase/client',()=>({supabase:{from:()=>({select:()=>({eq:()=>({eq:()=>({maybeSingle:async()=>({data:null,error:null})})})})})}}));
vi.mock('@/components/comercial/VentanaQaPanel',()=>({default:()=>null}));
afterEach(()=>{cleanup();vi.clearAllMocks();});
const campana={ id:'aaaaaaaa-1111-4111-8111-111111111111',revision:1,estado:'finalizada',contenido:{nombre:'Campaña sintética',segmentos:[],meses:[],promocion:null} } as unknown as Parameters<typeof CampanaCicloPanel>[0]['campana'];
const montar=()=>render(<QueryClientProvider client={new QueryClient({defaultOptions:{queries:{retry:false}}})}><CampanaCicloPanel campana={campana} esAdmin={true} onEditar={()=>{}} onCerrar={()=>{}} /></QueryClientProvider>);
it('muestra aceptación persistida sin atribuir entrega y conserva la lectura tras recarga',async()=>{
 mocks.indicadores.mockResolvedValue([{estado:'solicitud_aceptada',total:1}]);
 const primero=montar();
 const label=await screen.findByText('Solicitudes aceptadas por Kommo (no es entrega)');
 expect(label.parentElement).toHaveTextContent('1');
 expect(screen.getByText('Entregas acreditadas').parentElement).toHaveTextContent('0');
 primero.unmount(); montar();
 expect((await screen.findByText('Solicitudes aceptadas por Kommo (no es entrega)')).parentElement).toHaveTextContent('1');
 expect(mocks.envio).not.toHaveBeenCalled();
});
it('muestra resultados no disponibles ante fallo de lectura, no un cero',async()=>{
 mocks.indicadores.mockRejectedValue(new Error('fallo sintético'));
 montar();
 expect(await screen.findByRole('alert')).toHaveTextContent('No se pudieron consultar los resultados');
 expect(screen.queryByText('Solicitudes aceptadas por Kommo (no es entrega)')).not.toBeInTheDocument();
 expect(screen.getByText('Destinatarios preparados').parentElement).toHaveTextContent('No disponible');
 expect(mocks.envio).not.toHaveBeenCalled();
});
