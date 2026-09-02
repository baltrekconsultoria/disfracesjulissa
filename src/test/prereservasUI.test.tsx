import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter } from "react-router-dom";
import type { Prereserva } from "@/lib/prereservas";

// --- mocks de infraestructura -------------------------------------------------
const state = {
  prereservas: [] as Prereserva[],
  eventos: [] as any[],
  isAdmin: true,
  canWrite: true,
  convertir: vi.fn(),
  guardar: vi.fn(),
};

vi.mock("@/components/layout/AppLayout", () => ({
  default: ({ children }: any) => <div>{children}</div>,
}));

vi.mock("@/hooks/useAuth", () => ({
  useAuth: () => ({ profile: { id: "u1", almacen_operativo_id: null }, isAdmin: state.isAdmin }),
}));

vi.mock("@/hooks/usePermissions", () => ({
  usePermissions: () => ({
    hasPermission: (_m: string, a: string) => (a === "write" ? state.canWrite : true),
    canAccess: () => true,
    loading: false,
  }),
}));

vi.mock("@/components/alquileres/DisfrazPicker", () => ({
  default: ({ onSelect }: any) => (
    <button onClick={() => onSelect({ id: "d1", sku: "DJ-000777", nombre: "PLUTO", talla: "M" })}>
      elegir-disfraz
    </button>
  ),
}));

vi.mock("@/hooks/useKommoPrereservas", () => ({
  useKommoPrereservas: () => ({ data: state.prereservas, isLoading: false, isFetching: false, refetch: vi.fn() }),
  useKommoEventosInbound: () => ({ data: state.eventos, isLoading: false }),
  useGuardarPrereserva: () => ({ mutateAsync: state.guardar, isPending: false }),
  useConvertirPrereserva: () => ({ mutateAsync: state.convertir, isPending: false }),
}));

vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn(), info: vi.fn(), warning: vi.fn() } }));

import PrereservasKommo from "@/pages/PrereservasKommo";
import PrereservaDetailDialog from "@/components/alquileres/PrereservaDetailDialog";
import KommoEventosTable from "@/components/alquileres/KommoEventosTable";
import { toast } from "sonner";

function pre(over: Partial<Prereserva> = {}): Prereserva {
  return {
    id: "p1", kommo_lead_id: 111, kommo_contact_id: 222, pipeline_id: 1, status_id: 2,
    kommo_last_modified: 1000, nombre: "BARBARA JIMENEZ", dni: "12345678", telefono: "987654321",
    direccion: "AV LIMA 1", fecha_recoge: "2026-09-10T10:00:00Z", fecha_devuelve: "2026-09-12T10:00:00Z",
    sku_texto: "DJ-000123", texto_disfraz_solicitado: null, total: 120, a_cuenta: 50,
    medio_pago: "YAPE", canal_origen: "WHATSAPP", cliente_id: null, cliente_match_origen: null,
    estado: "completa", faltantes: [], ultimo_error: null, alquiler_numero_contrato: null,
    revisado_por: null, revisado_at: null, created_at: "2026-09-01T12:00:00Z", updated_at: "2026-09-01T12:00:00Z",
    ...over,
  };
}

function renderWith(ui: React.ReactElement) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}>
      <MemoryRouter>{ui}</MemoryRouter>
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  state.prereservas = [];
  state.eventos = [];
  state.isAdmin = true;
  state.canWrite = true;
  state.convertir = vi.fn();
  state.guardar = vi.fn();
  vi.clearAllMocks();
});

describe("bandeja de prereservas", () => {
  it("muestra el estado vacío explicativo", () => {
    renderWith(<PrereservasKommo />);
    expect(screen.getByText("No hay prereservas recibidas todavía.")).toBeInTheDocument();
    expect(screen.getByText(/aparecerán aquí para revisión/i)).toBeInTheDocument();
  });

  it("lista prereservas con documento oculto y faltantes", () => {
    state.prereservas = [pre({ nombre: "ANA", dni: "12345678" })];
    renderWith(<PrereservasKommo />);
    expect(screen.getByText("ANA")).toBeInTheDocument();
    expect(screen.getByText("•••••678")).toBeInTheDocument();
    expect(screen.getByText("WHATSAPP")).toBeInTheDocument();
  });

  it("filtra por búsqueda", async () => {
    state.prereservas = [pre({ id: "a", nombre: "ANA" }), pre({ id: "b", nombre: "BRUNO" })];
    renderWith(<PrereservasKommo />);
    fireEvent.change(screen.getByLabelText("Buscar prereservas"), { target: { value: "bruno" } });
    await waitFor(() => expect(screen.queryByText("ANA")).not.toBeInTheDocument());
    expect(screen.getByText("BRUNO")).toBeInTheDocument();
  });

  it("muestra 'Disfraz por resolver' con texto libre sin SKU", () => {
    state.prereservas = [pre({ sku_texto: null, texto_disfraz_solicitado: "Hombre Araña talla M" })];
    renderWith(<PrereservasKommo />);
    expect(screen.getByText(/Disfraz por resolver/)).toBeInTheDocument();
  });
});

describe("detalle de prereserva", () => {
  const abrir = (p: Prereserva) =>
    renderWith(<PrereservaDetailDialog prereserva={p} open onClose={() => {}} />);

  it("solo lectura: no puede editar ni convertir", () => {
    state.canWrite = false;
    abrir(pre());
    expect(screen.getByLabelText("Nombre")).toBeDisabled();
    expect(screen.queryByText("Guardar cambios")).not.toBeInTheDocument();
    expect(screen.queryByText("Convertir a alquiler")).not.toBeInTheDocument();
  });

  it("escritura: puede editar y guardar sellando la revisión", async () => {
    abrir(pre());
    const nombre = screen.getByLabelText("Nombre");
    expect(nombre).not.toBeDisabled();
    fireEvent.change(nombre, { target: { value: "NUEVA CLIENTA" } });
    fireEvent.click(screen.getByText("Guardar cambios"));
    await waitFor(() => expect(state.guardar).toHaveBeenCalled());
    expect(state.guardar.mock.calls[0][0]).toMatchObject({ id: "p1", userId: "u1" });
    expect(state.guardar.mock.calls[0][0].cambios.nombre).toBe("NUEVA CLIENTA");
  });

  it("muestra los faltantes detectados", () => {
    abrir(pre({ dni: null, fecha_recoge: null }));
    const bloque = screen.getByTestId("faltantes");
    expect(bloque.textContent).toMatch(/Faltantes \(2\)/);
    expect(bloque.textContent).toMatch(/Fecha de recojo/);
  });

  it("permite seleccionar manualmente un disfraz y guarda el SKU exacto", async () => {
    abrir(pre({ sku_texto: null, texto_disfraz_solicitado: "Pluto" }));
    fireEvent.click(screen.getByText("Seleccionar disfraz del inventario"));
    fireEvent.click(screen.getByText("elegir-disfraz"));
    await waitFor(() => expect(screen.getByText("DJ-000777")).toBeInTheDocument());
  });

  it("convertir está bloqueado con faltantes", () => {
    abrir(pre({ sku_texto: null }));
    expect(screen.getByText("Convertir a alquiler").closest("button")).toBeDisabled();
  });

  it("convertir está habilitado con la prereserva completa y pide confirmación", async () => {
    abrir(pre());
    const btn = screen.getByText("Convertir a alquiler").closest("button")!;
    expect(btn).not.toBeDisabled();
    fireEvent.click(btn);
    await waitFor(() => expect(screen.getByText("Confirmar conversión a alquiler")).toBeInTheDocument());
    expect(screen.getAllByText(/DJ-000123/).length).toBeGreaterThan(0);
    expect(state.convertir).not.toHaveBeenCalled();
  });

  it("conversión exitosa informa el contrato generado", async () => {
    state.convertir = vi.fn().mockResolvedValue({
      numero_contrato: "000500", cliente_id: "c1", cantidad_disfraces: 1, kommo_lead_id: 111,
    });
    abrir(pre());
    fireEvent.click(screen.getByText("Convertir a alquiler"));
    fireEvent.click(await screen.findByText("Convertir"));
    await waitFor(() => expect(state.convertir).toHaveBeenCalledWith("p1"));
    await waitFor(() => expect(toast.success).toHaveBeenCalled());
    expect((toast.success as any).mock.calls[0][0]).toMatch(/000500/);
  });

  it("conversión con error muestra mensaje accionable", async () => {
    state.convertir = vi.fn().mockRejectedValue(new Error("SKUs no encontrados, inactivos o ambiguos: DJ-9"));
    abrir(pre());
    fireEvent.click(screen.getByText("Convertir a alquiler"));
    fireEvent.click(await screen.findByText("Convertir"));
    await waitFor(() => expect(toast.error).toHaveBeenCalled());
    expect((toast.error as any).mock.calls[0][0]).toMatch(/SKU/);
  });

  it("una prereserva convertida no ofrece reconversión ni edición", () => {
    abrir(pre({ estado: "convertida", alquiler_numero_contrato: "000501" }));
    expect(screen.queryByText("Convertir a alquiler")).not.toBeInTheDocument();
    expect(screen.queryByText("Guardar cambios")).not.toBeInTheDocument();
    expect(screen.getByLabelText("Nombre")).toBeDisabled();
  });
});

describe("eventos inbound", () => {
  it("estado vacío y sin acciones de reproceso", () => {
    renderWith(<KommoEventosTable />);
    expect(screen.getByText("No hay eventos registrados todavía.")).toBeInTheDocument();
    expect(screen.queryByText(/reprocesar/i)).not.toBeInTheDocument();
  });

  it("solo lectura: muestra intentos y motivo ignorado", () => {
    state.eventos = [{
      id: "e1", kommo_lead_id: 999, pipeline_id: 7, status_id: 8, old_status_id: null,
      estado: "ignorado", intentos: 2, ultimo_error: null, motivo_ignorado: "pipeline_distinto",
      created_at: "2026-09-01T12:00:00Z", procesado_at: null,
    }];
    renderWith(<KommoEventosTable />);
    expect(screen.getByText("999")).toBeInTheDocument();
    expect(screen.getByText("pipeline_distinto")).toBeInTheDocument();
    expect(screen.queryByRole("button")).not.toBeInTheDocument();
  });

  it("la pestaña de eventos no se ofrece a usuarios no admin", () => {
    state.isAdmin = false;
    renderWith(<PrereservasKommo />);
    expect(screen.queryByText("Eventos Kommo")).not.toBeInTheDocument();
  });
});
