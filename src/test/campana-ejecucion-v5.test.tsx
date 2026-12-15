import { afterEach, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import CampanaCicloPanel from '@/components/comercial/CampanaCicloPanel';
import { TEXTO_PLANTILLA_APROBADO } from '@/lib/comercial/campanasCiclo';

const mocks = vi.hoisted(() => ({ estado: vi.fn(), ejecucion: vi.fn(), recursos: vi.fn(), transicion: vi.fn() }));
vi.mock('@/lib/comercial/campanasCiclo', async () => {
  const actual = await vi.importActual<typeof import('@/lib/comercial/campanasCiclo')>('@/lib/comercial/campanasCiclo');
  return { ...actual, cicloCampanas: { ...actual.cicloCampanas, indicadores: async () => [{ estado: 'pendiente', total: 12 }, { estado: 'excluido', total: 3 }], estadoEjecucion: mocks.estado, ejecucion: mocks.ejecucion, recursos: mocks.recursos, transicion: mocks.transicion } };
});
vi.mock('@/lib/comercial/campanasCartera', async () => {
  const actual = await vi.importActual<typeof import('@/lib/comercial/campanasCartera')>('@/lib/comercial/campanasCartera');
  return { ...actual, consultarCartera: async () => ({ clasificacion: [], cumpleanos: [], consentimientos: [], telefonos: [], bajas: [] }) };
});
vi.mock('@/integrations/supabase/client', () => ({ supabase: { from: () => ({ select: () => ({ eq: () => ({ eq: () => ({ maybeSingle: async () => ({ data: { id: 'a', destinatarios: 12, plantilla_id: 145739 }, error: null }) }) }) }) }) } }));
vi.mock('@/components/comercial/VentanaQaPanel', () => ({ default: () => null }));
afterEach(() => { cleanup(); vi.clearAllMocks(); });
type Props = Parameters<typeof CampanaCicloPanel>[0];
const campana = (estado: string) => ({ id: 'aaaaaaaa-1111-4111-8111-111111111111', revision: 4, estado, contenido: { nombre: 'CAMPAÑA SINTÉTICA', segmentos: [], meses: [], promocion: null, mensaje: 'NOTA INTERNA' } }) as unknown as Props['campana'];
const montar = (estado = 'aprobada', esAdmin = true) => render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><CampanaCicloPanel campana={campana(estado)} esAdmin={esAdmin} onEditar={() => {}} onCerrar={() => {}} /></QueryClientProvider>);
const base = { frecuencia_dias: 30, estado: 'aprobada', trabajador_activo: false, pendientes: 12, bloqueo: null, exclusiones: { baja: 2, frecuencia: 1 } };

it('con el envío general apagado no se puede ejecutar y se explica por qué', async () => {
  mocks.estado.mockResolvedValue({ ...base, envio_habilitado: false, bloqueo: 'ENVIO_DESHABILITADO' });
  montar();
  await screen.findByText('Apagado');
  expect(screen.getByRole('button', { name: 'Ejecutar campaña' })).toBeDisabled();
  expect(screen.getByText(/Ejecutar campaña: El envío general de campañas está apagado/)).toBeInTheDocument();
  expect(mocks.ejecucion).not.toHaveBeenCalled();
});
it('muestra el texto real de la plantilla y nunca la nota interna como contenido enviado', async () => {
  mocks.estado.mockResolvedValue({ ...base, envio_habilitado: false });
  montar();
  const titulo = await screen.findByText('Mensaje que recibirá el cliente');
  expect(titulo.parentElement).toHaveTextContent('responde BAJA');
  expect(titulo.parentElement).toHaveTextContent('La nota interna de la campaña no se envía');
  expect(titulo.parentElement).not.toHaveTextContent('NOTA INTERNA');
});
it('ejecutar exige ver destinatarios y plantilla, Kommo verificado y confirmación explícita', async () => {
  mocks.estado.mockResolvedValue({ ...base, envio_habilitado: true });
  mocks.recursos.mockResolvedValue({ ok: true, codigo: 'RECURSOS_VERIFICADOS' });
  mocks.ejecucion.mockResolvedValue({ ok: true, codigo: 'EJECUCION_INICIADA' });
  montar();
  const boton = await screen.findByRole('button', { name: 'Ejecutar campaña' });
  await waitFor(() => expect(boton).toBeEnabled());
  fireEvent.click(boton);
  const dialogo = await screen.findByRole('alertdialog');
  expect(dialogo).toHaveTextContent('12 destinatario(s)');
  expect(dialogo).toHaveTextContent('dj_fidelizacion_clientes_v1');
  expect(dialogo).toHaveTextContent(TEXTO_PLANTILLA_APROBADO.split('\n')[1]);
  expect(dialogo).toHaveTextContent('límite de 30 días');
  await within(dialogo).findByText(/verificados ahora/);
  const confirmar = within(dialogo).getByRole('button', { name: 'Confirmar envío' });
  expect(confirmar).toBeDisabled(); expect(mocks.ejecucion).not.toHaveBeenCalled();
  fireEvent.click(within(dialogo).getByRole('checkbox'));
  await waitFor(() => expect(confirmar).toBeEnabled());
  fireEvent.click(confirmar);
  await waitFor(() => expect(mocks.ejecucion).toHaveBeenCalledWith('aaaaaaaa-1111-4111-8111-111111111111', 4, 'ejecutar', 12, true));
  expect(mocks.ejecucion).toHaveBeenCalledTimes(1);
});
it('si Kommo no verifica la plantilla, no se puede confirmar', async () => {
  mocks.estado.mockResolvedValue({ ...base, envio_habilitado: true });
  mocks.recursos.mockResolvedValue({ ok: false, codigo: 'PLANTILLA_TEXTO_DISTINTO' });
  montar();
  const boton = await screen.findByRole('button', { name: 'Ejecutar campaña' });
  await waitFor(() => expect(boton).toBeEnabled()); fireEvent.click(boton);
  const dialogo = await screen.findByRole('alertdialog');
  await within(dialogo).findByText(/plantilla aprobada de WhatsApp no está disponible o cambió/);
  fireEvent.click(within(dialogo).getByRole('checkbox'));
  expect(within(dialogo).getByRole('button', { name: 'Confirmar envío' })).toBeDisabled();
});
it('en ejecución muestra el avance, los motivos de exclusión y permite pausar; sin administrador no hay acciones', async () => {
  mocks.estado.mockResolvedValue({ ...base, estado: 'en_ejecucion', envio_habilitado: true, trabajador_activo: true, pendientes: 7 });
  const v = montar('en_ejecucion');
  expect(await screen.findByText(/quedan 7 pendiente/)).toBeInTheDocument();
  expect(screen.getByText('Número con BAJA registrada: 2')).toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Pausar' })).toBeEnabled();
  expect(screen.queryByRole('button', { name: 'Continuar procesamiento' })).not.toBeInTheDocument();
  v.unmount(); montar('en_ejecucion', false);
  await screen.findByText('Esta campaña no admite más acciones.');
  expect(screen.queryByRole('button', { name: 'Pausar' })).not.toBeInTheDocument();
});
