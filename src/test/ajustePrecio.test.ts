import { describe, it, expect } from "vitest";
import { calcularPrecioAjustado } from "@/lib/ajustePrecio";

describe("ajuste masivo de precios", () => {
  it("sube 10% sin redondeo comercial (75 → 82.50)", () => {
    expect(calcularPrecioAjustado(75, 10, "subir")).toBe(82.5);
  });
  it("baja 10% (120 → 108)", () => {
    expect(calcularPrecioAjustado(120, 10, "bajar")).toBe(108);
  });
  it("ajustes sucesivos se acumulan sobre el precio actual", () => {
    const p1 = calcularPrecioAjustado(100, 10, "subir");
    expect(calcularPrecioAjustado(p1, 5, "subir")).toBe(115.5);
  });
  it("no tiene límite al subir (200%)", () => {
    expect(calcularPrecioAjustado(50, 200, "subir")).toBe(150);
  });
  it("rechaza porcentaje 0 y bajar más del 100%", () => {
    expect(() => calcularPrecioAjustado(50, 0, "subir")).toThrow();
    expect(() => calcularPrecioAjustado(50, 101, "bajar")).toThrow();
  });
});
