import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import ClientesComercial from '@/pages/ClientesComercial';

vi.mock('@/components/layout/AppLayout', () => ({ default: ({ children }: { children: React.ReactNode }) => <main>{children}</main> }));
vi.mock('@/components/comercial/PromocionesAdmin', () => ({ default: () => null }));
vi.mock('@/components/comercial/CampanasAdmin', () => ({ default: () => null }));
vi.mock('@/components/comercial/CumpleanosPendientes', () => ({ default: () => null }));
vi.mock('@/components/comercial/ConsentimientoPromocional', () => ({ default: () => null }));
vi.mock('@/components/comercial/HerramientasQa', () => ({ default: () => null }));
vi.mock('@/lib/comercial/clienteComercial', () => ({ consultarCumpleanos: async () => null, guardarCumpleanos: vi.fn() }));
vi.mock('@/lib/comercial/clasificacion', async importOriginal => ({
  ...await importOriginal<typeof import('@/lib/comercial/clasificacion')>(),
  fetchClasificacion: async () => [], fetchMarcas: async () => [],
}));
vi.mock('@/integrations/supabase/client', () => ({ supabase: {
  from: (table: string) => {
    const result = Promise.resolve({ data: table === 'clientes' ? [{ id: 'cliente-1', nombre: 'CLIENTE DE PRUEBA', activo: true, dni: null, telefono: null }] : [], error: null });
    const chain: Record<string, unknown> = { then: result.then.bind(result) };
    for (const method of ['select', 'order', 'range', 'eq', 'ilike', 'in']) chain[method] = () => chain;
    return chain;
  },
  rpc: async () => ({ data: [], error: null }),
} }));
afterEach(cleanup);
function montar() {
  render(<MemoryRouter><QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><ClientesComercial /></QueryClientProvider></MemoryRouter>);
}
const lista = () => screen.getByRole('button', { name: /^Lista de clientes$/ });
describe('lista desplegable de clientes', () => {
  it('oculta inicialmente los nombres y permite abrir y cerrar sin borrar la selección', async () => {
    montar();
    expect(lista()).toHaveAttribute('aria-expanded', 'false');
    expect(screen.queryByRole('button', { name: 'CLIENTE DE PRUEBA' })).not.toBeInTheDocument();
    fireEvent.click(lista());
    fireEvent.click(await screen.findByRole('button', { name: 'CLIENTE DE PRUEBA' }));
    expect(await screen.findByText('Ficha: CLIENTE DE PRUEBA')).toBeInTheDocument();
    fireEvent.click(lista());
    fireEvent.click(lista());
    expect(screen.getByText('Ficha: CLIENTE DE PRUEBA')).toBeInTheDocument();
  });
  it.each(['buscar', 'estado', 'clasificacion', 'tarjeta'])('abre automáticamente al usar %s', async accion => {
    montar();
    await waitFor(() => expect(screen.getByLabelText('Buscar cliente')).toBeEnabled());
    if (accion === 'buscar') fireEvent.click(screen.getByRole('button', { name: /^Buscar$/ }));
    if (accion === 'estado') fireEvent.change(screen.getByLabelText('Estado'), { target: { value: 'activos' } });
    if (accion === 'clasificacion') fireEvent.change(screen.getByLabelText('Clasificación'), { target: { value: 'nuevo' } });
    if (accion === 'tarjeta') fireEvent.click(screen.getByRole('button', { name: /^Sin operaciones/ }));
    expect(lista()).toHaveAttribute('aria-expanded', 'true');
    await waitFor(() => expect(screen.queryByText('Cargando clientes…')).not.toBeInTheDocument());
    fireEvent.click(lista());
    expect(lista()).toHaveAttribute('aria-expanded', 'false');
  });
});
