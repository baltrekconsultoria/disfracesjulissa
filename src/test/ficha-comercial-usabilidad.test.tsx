import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import ConsentimientoPromocional from '@/components/comercial/ConsentimientoPromocional';
import HerramientasQa from '@/components/comercial/HerramientasQa';
import { ahoraLimaLocal, estadoConsentimiento, fechaHoraLimaAIso, presentarFrecuencia } from '@/lib/comercial/fichaComercial';
import { validarConsentimiento } from '@/lib/comercial/consentimientoPromocional';

const mocks = vi.hoisted(() => ({ rpc: vi.fn(), admin: true }));
vi.mock('@/hooks/useAuth', () => ({ useAuth: () => ({ isAdmin: mocks.admin, loading: false }) }));
vi.mock('@/integrations/supabase/client', () => ({ supabase: { rpc: mocks.rpc } }));
afterEach(() => { cleanup(); vi.clearAllMocks(); mocks.admin = true; });

const CLIENTE = 'aaaaaaaa-1111-4111-8111-111111111111';
const registro = { id: 'r1', cliente_id: CLIENTE, revision: 1, estado: 'otorgado', telefono: '+51999000111', origen: 'FORMULARIO', evidencia: 'FICHA FIRMADA', texto_version: 'V1', ocurrido_at: '2026-12-01T15:30:00+00:00', created_at: '2026-12-01T16:00:00+00:00', registrado_por: 'u1' };
function servidor(historial: unknown[] = [], bajas: string[] = []) {
  mocks.rpc.mockImplementation(async (nombre: string) => {
    if (nombre === 'listar_consentimientos_v5') return { data: historial, error: null };
    if (nombre === 'clientes_con_baja_v5') return { data: bajas, error: null };
    if (nombre === 'registrar_baja_administrativa_v5') return { data: [{ resultado: 'registrado', revocados: 1, qa_revocadas: 0 }], error: null };
    if (nombre === 'registrar_consentimiento_v5') return { data: registro, error: null };
    return { data: [], error: null };
  });
}
const montar = (ui: React.ReactElement) => render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>{ui}</QueryClientProvider>);
const llamadas = (nombre: string) => mocks.rpc.mock.calls.filter(c => c[0] === nombre);

describe('fechas de la ficha comercial', () => {
  it('convierte el control visual a ISO 8601 con zona de Perú, aceptado por la validación existente', () => {
    expect(fechaHoraLimaAIso('2026-12-15T10:30')).toBe('2026-12-15T10:30:00-05:00');
    expect(fechaHoraLimaAIso('')).toBe('');
    expect(validarConsentimiento({ estado: 'otorgado', telefono: '+51999000111', origen: 'FORMULARIO', evidencia: 'FICHA FIRMADA', texto_version: 'V1', ocurrido_at: fechaHoraLimaAIso('2026-12-15T10:30') }, new Date('2026-12-15T16:00:00Z'))).toBeNull();
  });
  it('el máximo del control es la hora actual de Perú', () => {
    expect(ahoraLimaLocal(new Date('2026-12-15T16:56:00Z'))).toBe('2026-12-15T11:56');
  });
});

describe('estado actual del consentimiento', () => {
  const h = [{ revision: 1, estado: 'otorgado' as const, telefono: '+51999000111' }];
  it('sin registros no hay consentimiento', () => expect(estadoConsentimiento([], '999000111', false).clave).toBe('sin_registro'));
  it('otorgado para el número actual está vigente, aunque el formato guardado sea distinto', () => expect(estadoConsentimiento(h, '999 000 111', false).vigente).toBe(true));
  it('otorgado para otro número no está vigente', () => expect(estadoConsentimiento(h, '+51988777666', false).clave).toBe('otro_numero'));
  it('la revocación posterior prevalece', () => expect(estadoConsentimiento([...h, { revision: 2, estado: 'revocado', telefono: '+51999000111' }], '+51999000111', false).clave).toBe('revocado'));
  it('la BAJA prevalece sobre una autorización', () => expect(estadoConsentimiento(h, '+51999000111', true)).toMatchObject({ clave: 'baja', vigente: false }));
});

describe('frecuencia anual estimada', () => {
  it('dos contratos el mismo día no se anualizan a 365,25', () => {
    const f = presentarFrecuencia({ contratos_validos: 2, primera_operacion: '2026-12-14', frecuencia_anual: 365.25 }, '2026-12-15');
    expect(f.valor).toBe('Historial reciente'); expect(f.valor).not.toContain('365'); expect(f.nota).toContain('90 días');
  });
  it('con 90 días o más muestra el promedio calculado por el servidor', () => {
    expect(presentarFrecuencia({ contratos_validos: 4, primera_operacion: '2025-12-15', frecuencia_anual: 3.99 }, '2026-12-15').valor).toBe('4 por año');
    expect(presentarFrecuencia({ contratos_validos: 1, primera_operacion: '2026-09-17', frecuencia_anual: 4.06 }, '2026-12-15').valor).toBe('4.1 por año');
    expect(presentarFrecuencia({ contratos_validos: 1, primera_operacion: '2026-09-18', frecuencia_anual: 4.1 }, '2026-12-15').valor).toBe('Historial reciente');
  });
  it('sin contratos no muestra cifra', () => expect(presentarFrecuencia({ contratos_validos: 0, primera_operacion: null, frecuencia_anual: 0 }, '2026-12-15').valor).toBe('Sin contratos'));
});

describe('ficha: consentimiento comercial y BAJA', () => {
  it('muestra el estado, teléfono, origen, evidencia y fecha; no incluye herramientas de QA', async () => {
    servidor([registro]);
    montar(<ConsentimientoPromocional clienteId={CLIENTE} telefonoActual="999000111" />);
    const seccion = screen.getByRole('region', { name: 'Consentimiento comercial por WhatsApp' });
    expect(await within(seccion).findByText('Autorizado')).toBeInTheDocument();
    expect(seccion).toHaveTextContent('Teléfono autorizado+51999000111');
    expect(seccion).toHaveTextContent('Origen de la autorizaciónFORMULARIO');
    expect(seccion).toHaveTextContent('Evidencia del consentimientoFICHA FIRMADA');
    expect(seccion).toHaveTextContent('Fecha de otorgamiento01/12/2026, 10:30');
    expect(seccion).toHaveTextContent('Historial de autorizaciones');
    expect(seccion).not.toHaveTextContent(/QA|ISO 8601/);
  });
  it('un cliente con BAJA aparece bloqueado aunque tenga autorización', async () => {
    servidor([registro], [CLIENTE]);
    montar(<ConsentimientoPromocional clienteId={CLIENTE} telefonoActual="999000111" />);
    expect(await screen.findByText('Bloqueado por BAJA')).toBeInTheDocument();
  });
  it('registra el consentimiento con la fecha del control visual convertida a formato técnico', async () => {
    servidor([]);
    montar(<ConsentimientoPromocional clienteId={CLIENTE} telefonoActual="999000111" />);
    await screen.findByText('Sin consentimiento registrado');
    fireEvent.change(screen.getByLabelText('Teléfono autorizado'), { target: { value: '+51999000111' } });
    fireEvent.change(screen.getByLabelText('Origen de la autorización'), { target: { value: 'formulario' } });
    fireEvent.change(screen.getByLabelText('Evidencia del consentimiento'), { target: { value: 'Ficha firmada' } });
    fireEvent.change(screen.getByLabelText(/Texto que aceptó el cliente/), { target: { value: 'v1' } });
    fireEvent.change(screen.getByLabelText(/Fecha y hora de otorgamiento/), { target: { value: '2026-12-01T10:30' } });
    fireEvent.click(screen.getByRole('button', { name: 'Registrar consentimiento' }));
    await waitFor(() => expect(llamadas('registrar_consentimiento_v5')).toHaveLength(1));
    expect(llamadas('registrar_consentimiento_v5')[0][1]).toMatchObject({ p_cliente: CLIENTE, p_estado: 'otorgado', p_telefono: '+51999000111', p_ocurrido_at: '2026-12-01T10:30:00-05:00' });
  });
  it('la BAJA exige confirmación informada antes de registrarse y cancelar no registra nada', async () => {
    servidor([]);
    montar(<ConsentimientoPromocional clienteId={CLIENTE} telefonoActual="999000111" />);
    const baja = screen.getByRole('heading', { name: 'Registrar solicitud de BAJA' }).parentElement!;
    expect(baja).toHaveTextContent('Esta acción bloquea futuros envíos al número indicado');
    fireEvent.click(within(baja).getByRole('button', { name: 'Registrar solicitud de BAJA' }));
    expect(await within(baja).findByRole('alert')).toBeInTheDocument();
    expect(screen.queryByRole('alertdialog')).toBeNull();
    fireEvent.change(within(baja).getByLabelText('Referencia de la conversación o mensaje en Kommo'), { target: { value: 'TALK 1 MSG 2' } });
    fireEvent.change(within(baja).getByLabelText('Teléfono del cliente'), { target: { value: '+51999000111' } });
    fireEvent.change(within(baja).getByLabelText(/Fecha y hora de la solicitud/), { target: { value: '2026-12-01T10:30' } });
    fireEvent.change(within(baja).getByLabelText('Evidencia de la solicitud'), { target: { value: 'Respondió BAJA en el chat' } });
    fireEvent.click(within(baja).getByRole('button', { name: 'Registrar solicitud de BAJA' }));
    let dialogo = await screen.findByRole('alertdialog');
    expect(dialogo).toHaveTextContent('afecta las comunicaciones comerciales asociadas al número +51999000111');
    fireEvent.click(within(dialogo).getByRole('button', { name: 'Cancelar' }));
    await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull());
    expect(llamadas('registrar_baja_administrativa_v5')).toHaveLength(0);
    fireEvent.click(within(baja).getByRole('button', { name: 'Registrar solicitud de BAJA' }));
    dialogo = await screen.findByRole('alertdialog');
    fireEvent.click(within(dialogo).getByRole('button', { name: 'Confirmar BAJA' }));
    await waitFor(() => expect(llamadas('registrar_baja_administrativa_v5')).toHaveLength(1));
    expect(llamadas('registrar_baja_administrativa_v5')[0][1]).toMatchObject({ p_mensaje_id: 'TALK 1 MSG 2', p_telefono: '+51999000111', p_contacto: null, p_recibido_at: '2026-12-01T10:30:00-05:00' });
  });
});

describe('herramientas técnicas de pruebas', () => {
  it('están contraídas, no consultan nada hasta abrirse y no se muestran a quien no es administrador', () => {
    servidor();
    montar(<HerramientasQa clienteId={CLIENTE} />);
    expect(screen.getByText(/Herramientas técnicas de pruebas/)).toBeInTheDocument();
    expect(screen.queryByText('Autorización exclusiva de QA')).toBeNull();
    expect(mocks.rpc).not.toHaveBeenCalled();
    cleanup(); mocks.admin = false;
    const { container } = montar(<HerramientasQa clienteId={CLIENTE} />);
    expect(container).toBeEmptyDOMElement();
  });
});

describe('autorizaciones marcadas al firmar contratos', () => {
  const aceptacion = { id: 'ac-1', numero_contrato: '000700', cliente_id: CLIENTE, resultado: 'registrado', consentimiento_id: 'r1', telefono: '+51999000111', texto_version: 'CONTRATO-WHATSAPP-V1', texto: 'Autorizo voluntariamente a Disfraces Julissa…', firma_at: '2026-12-15T19:00:00+00:00', created_at: '2026-12-15T19:00:02+00:00' };
  it('la ficha muestra contrato, resultado, teléfono, versión, texto aceptado y referencia', async () => {
    servidor([registro]);
    mocks.rpc.mockImplementation(async (nombre: string) => nombre === 'listar_aceptaciones_contrato_v5' ? { data: [aceptacion, { ...aceptacion, id: 'ac-2', numero_contrato: '000701', resultado: 'bloqueado_baja', consentimiento_id: null }], error: null } : nombre === 'clientes_con_baja_v5' ? { data: [], error: null } : { data: [registro], error: null });
    montar(<ConsentimientoPromocional clienteId={CLIENTE} telefonoActual="999000111" aceptacionesContrato />);
    const zona = await screen.findByLabelText('Autorizaciones marcadas al firmar contratos');
    await within(zona).findByText('Contrato N° 000700');
    expect(within(zona).getByText('Autorización registrada')).toBeTruthy();
    expect(within(zona).getByText('No registrada: número con BAJA')).toBeTruthy();
    expect(within(zona).getAllByText(/Versión del texto: CONTRATO-WHATSAPP-V1/).length).toBe(2);
    expect(within(zona).getAllByText('Autorizo voluntariamente a Disfraces Julissa…').length).toBe(2);
    expect(within(zona).getByText('Referencia de la aceptación: ac-1')).toBeTruthy();
    expect(llamadas('listar_aceptaciones_contrato_v5')).toEqual([['listar_aceptaciones_contrato_v5', { p_cliente: CLIENTE }]]);
  });
  it('con la función apagada la ficha no cambia ni consulta', async () => {
    servidor([registro]);
    montar(<ConsentimientoPromocional clienteId={CLIENTE} telefonoActual="999000111" aceptacionesContrato={false} />);
    await screen.findByText('Autorizado');
    expect(screen.queryByLabelText('Autorizaciones marcadas al firmar contratos')).toBeNull();
    expect(llamadas('listar_aceptaciones_contrato_v5')).toHaveLength(0);
  });
});
