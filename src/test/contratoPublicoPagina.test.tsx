import { describe, expect, it, vi, afterEach } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import ContratoPublico, { esTokenValido } from "@/pages/ContratoPublico";

const TOKEN = "9c39d2fb-ee65-40e4-b383-aad32a8d0dbf";

afterEach(() => vi.unstubAllGlobals());

function renderRuta(path: string) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path="/contrato/:token" element={<ContratoPublico />} />
        <Route path="/login" element={<div>PANTALLA LOGIN</div>} />
      </Routes>
    </MemoryRouter>,
  );
}

describe("5. página pública /contrato/:token", () => {
  it("se muestra sin sesión y no redirige a login", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response(null, { status: 200 })));
    renderRuta(`/contrato/${TOKEN}`);
    expect(screen.getByRole("heading", { name: /Contrato de Disfraces Julissa/i })).toBeInTheDocument();
    expect(screen.queryByText("PANTALLA LOGIN")).not.toBeInTheDocument();
    await waitFor(() => expect(screen.getByRole("link", { name: /Ver \/ Descargar contrato/i })).toBeInTheDocument());
  });

  it("token inexistente muestra 'Contrato no encontrado'", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response(null, { status: 404 })));
    renderRuta(`/contrato/${TOKEN}`);
    await waitFor(() => expect(screen.getByText(/Contrato no encontrado/i)).toBeInTheDocument());
  });

  it("token inválido no llega a consultar el endpoint", async () => {
    const f = vi.fn();
    vi.stubGlobal("fetch", f);
    renderRuta("/contrato/abc");
    await waitFor(() => expect(screen.getByText(/Contrato no encontrado/i)).toBeInTheDocument());
    expect(f).not.toHaveBeenCalled();
  });

  it("no muestra datos del cliente en el HTML", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response(null, { status: 200 })));
    const { container } = renderRuta(`/contrato/${TOKEN}`);
    await waitFor(() => expect(screen.getByRole("link")).toBeInTheDocument());
    expect(container.textContent).not.toMatch(/DNI|lead|cliente:/i);
  });

  it("valida el formato del token", () => {
    expect(esTokenValido(TOKEN)).toBe(true);
    expect(esTokenValido("abc")).toBe(false);
    expect(esTokenValido(null)).toBe(false);
  });
});
