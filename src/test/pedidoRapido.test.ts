import { describe, it, expect } from "vitest";
import { validarPedidoRapido, ESTANDAR_PEDIDO, PIEZAS_FRECUENTES } from "@/components/inventory/DisfrazPedidoRapidoDialog";

describe("alta rápida de disfraz a pedido", () => {
  it("exige nombre, talla y al menos una pieza", () => {
    expect(validarPedidoRapido({ nombre: "", talla: "M", piezas: ["CAPA"] })).toMatch(/nombre/);
    expect(validarPedidoRapido({ nombre: "MAGO", talla: "", piezas: ["CAPA"] })).toMatch(/talla/);
    expect(validarPedidoRapido({ nombre: "MAGO", talla: "M", piezas: [] })).toMatch(/pieza/);
    expect(validarPedidoRapido({ nombre: "MAGO", talla: "M", piezas: ["CAPA"] })).toBeNull();
  });
  it("usa los valores estándar del mismo alta", () => {
    expect(ESTANDAR_PEDIDO.categoria).toBe("otros");
    expect(ESTANDAR_PEDIDO.condicion_general).toBe("nuevo");
    expect(PIEZAS_FRECUENTES).toContain("CAPA");
  });
});
