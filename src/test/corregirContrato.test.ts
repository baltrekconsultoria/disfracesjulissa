import { describe, it, expect } from "vitest";
import { validarCorreccion, puedeCorregirContrato } from "@/components/alquileres/CorregirContratoDialog";

const ok = { nombre: "ALICIA PIZARRO", dni: "42212303", telefono: "987654321", motivo: "DNI MAL DIGITADO" };

describe("corrección de contrato", () => {
  it("acepta datos válidos", () => expect(validarCorreccion(ok)).toBeNull());
  it("exige motivo de 10+ caracteres", () => expect(validarCorreccion({ ...ok, motivo: "error" })).toMatch(/motivo/));
  it("rechaza DNI inválido", () => expect(validarCorreccion({ ...ok, dni: "00000000" })).toMatch(/Documento/));
  it("admin siempre puede", () => expect(puedeCorregirContrato(true, false, "2020-01-01")).toBe(true));
  it("operador dentro de 24h", () => {
    const now = Date.now();
    expect(puedeCorregirContrato(false, true, new Date(now - 3600e3).toISOString(), now)).toBe(true);
  });
  it("operador después de 24h no", () => {
    const now = Date.now();
    expect(puedeCorregirContrato(false, true, new Date(now - 25 * 3600e3).toISOString(), now)).toBe(false);
  });
  it("sin permiso no", () => expect(puedeCorregirContrato(false, false, null)).toBe(false));
});
