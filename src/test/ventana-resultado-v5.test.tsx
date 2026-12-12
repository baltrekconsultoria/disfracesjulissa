import { afterEach, expect, it, vi } from 'vitest';
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import VentanaQaPanel from '@/components/comercial/VentanaQaPanel';

const mocks = vi.hoisted(() => ({ enviar: vi.fn(), abrir: vi.fn() }));
vi.mock('@/lib/comercial/ventanaQa', async () => {
  const actual = await vi.importActual<typeof import('@/lib/comercial/ventanaQa')>('@/lib/comercial/ventanaQa');
  return { ...actual, CAMPANA_VENTANA_QA: 'aaaaaaaa-1111-4111-8111-111111111111',
    consultarVentana: async () => ({ estado_actual: 'consumida', habilitada: false, puede_abrir: false, bloqueo_procesamiento: true, proceso_estado: 'aceptado', motivo: 'REVISION_ADMINISTRATIVA_REQUERIDA' }),
    recursosVentana: async () => ({ ok: true, codigo: 'RECURSOS_VERIFICADOS' }), enviarVentana: mocks.enviar, abrirVentana: mocks.abrir };
});
afterEach(cleanup);
it('tras recarga muestra discrepancia sin ofrecer otro envío', async () => {
  const mount = () => render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><VentanaQaPanel id="aaaaaaaa-1111-4111-8111-111111111111" revision={1} aceptadas={0} /></QueryClientProvider>);
  const first = mount();
  expect(await screen.findByRole('alert')).toHaveTextContent('el indicador no la refleja');
  expect(screen.getByRole('button', { name: 'Envío controlado QA' })).toBeDisabled();
  first.unmount(); mount();
  await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent('el indicador no la refleja'));
  expect(screen.getByRole('button', { name: 'Envío controlado QA' })).toBeDisabled();
  expect(mocks.enviar).not.toHaveBeenCalled(); expect(mocks.abrir).not.toHaveBeenCalled();
});

