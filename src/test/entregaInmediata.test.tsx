import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";

/** SignaturePad usa canvas: se sustituye por un doble controlable. */
const pads: { empty: boolean }[] = [];
vi.mock("@/components/alquileres/SignaturePad", () => {
  const React = require("react");
  return {
    default: React.forwardRef((props: any, ref: any) => {
      const estado = { empty: true };
      pads.push(estado);
      React.useImperativeHandle(ref, () => ({
        clear: () => { estado.empty = true; },
        isEmpty: () => estado.empty,
        toDataURL: () => "data:image/png;base64,firma",
      }));
      return (
        <button
          type="button"
          onClick={() => { estado.empty = false; props.onChange?.(false); }}
        >
          firmar
        </button>
      );
    }),
  };
});

vi.mock("sonner", () => ({ toast: { error: (m: string) => console.log("TOASTERR", m), warning: () => {}, success: () => {} } }));

vi.mock("@/components/alquileres/ClienteEditDialog", () => ({ default: () => null }));

import EntregaInmediataDialog from "@/components/alquileres/EntregaInmediataDialog";

const baseProps = {
  open: true,
  onClose: vi.fn(),
  clienteId: "c1",
  clienteNombre: "KEVIN RAMOS",
  clienteDni: "72696484",
  disfraces: [{ sku: "DJ-000602", nombre: "PLUTO", talla: "12" }],
  total: 100,
  aCuenta: 100,
};

describe("ventana única de entrega inmediata", () => {
  beforeEach(() => { pads.length = 0; vi.clearAllMocks(); });

  it("muestra los campos de contrato y de entrega en una sola ventana", () => {
    render(<EntregaInmediataDialog {...baseProps} onConfirm={vi.fn()} />);
    expect(screen.getByText(/Contrato y entrega/i)).toBeTruthy();
    expect(screen.getByText(/¿Quién recoge\?/i)).toBeTruthy();
    expect(screen.getByText(/Garantía recibida/i)).toBeTruthy();
    expect(screen.getByText(/acepta los términos y condiciones/i)).toBeTruthy();
    expect(screen.getByText(/Firma del cliente \(contrato y recepción\)/i)).toBeTruthy();
  });

  it("muestra una sola ventana de firma", () => {
    render(<EntregaInmediataDialog {...baseProps} onConfirm={vi.fn()} />);
    expect(screen.getAllByText("firmar")).toHaveLength(1);
  });

  it("no permite confirmar sin firma ni sin aceptar los términos", () => {
    render(<EntregaInmediataDialog {...baseProps} onConfirm={vi.fn()} />);
    const boton = screen.getByRole("button", { name: /Generar contrato y registrar entrega/i });
    expect((boton as HTMLButtonElement).disabled).toBe(true);
  });

  it("exige una garantía antes de registrar la entrega", async () => {
    const onConfirm = vi.fn();
    render(<EntregaInmediataDialog {...baseProps} onConfirm={onConfirm} />);
    fireEvent.click(screen.getByText("firmar"));
    fireEvent.click(screen.getByLabelText(/acepta los términos y condiciones/i));
    fireEvent.click(screen.getByRole("button", { name: /Generar contrato y registrar entrega/i }));
    await waitFor(() => expect(onConfirm).not.toHaveBeenCalled());
  });

  it("envía la misma firma para el contrato y para la recepción", async () => {
    const onConfirm = vi.fn();
    render(<EntregaInmediataDialog {...baseProps} onConfirm={onConfirm} />);
    fireEvent.click(screen.getByText("firmar"));
    fireEvent.click(screen.getByLabelText(/acepta los términos y condiciones/i));
    fireEvent.click(screen.getByRole("button", { name: /^DNI$/i }));

    const b = screen.getByRole("button", { name: /Generar contrato y registrar entrega/i }) as HTMLButtonElement;
    console.log("DISABLED", b.disabled);
    fireEvent.click(b);
    await waitFor(() => expect(onConfirm).toHaveBeenCalled());
    const payload = onConfirm.mock.calls[0][0];
    expect(payload.firmaAceptado).toBe("data:image/png;base64,firma");
    expect(payload.recibi.firma_recibi).toBe(payload.firmaAceptado);
  });
});
