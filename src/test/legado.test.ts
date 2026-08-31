import { describe, it, expect } from "vitest";
import { esAlquilerLegado, identidadNoVerificada } from "@/lib/legado";

describe("esAlquilerLegado", () => {
  it("marca como legado un registro sin PDF, sin firmas y sin total", () => {
    expect(
      esAlquilerLegado({ contrato_generado_at: null, firma_cliente_at: null, firma_recibi_at: null, total: null })
    ).toBe(true);
  });

  it("no marca legado si tiene PDF generado", () => {
    expect(
      esAlquilerLegado({ contrato_generado_at: "2026-06-25T00:00:00Z", firma_cliente_at: null, firma_recibi_at: null, total: null })
    ).toBe(false);
  });

  it("no marca legado si tiene firma ACEPTADO o RECIBÍ", () => {
    expect(esAlquilerLegado({ firma_cliente_at: "2026-06-25T00:00:00Z", total: null })).toBe(false);
    expect(esAlquilerLegado({ firma_recibi_at: "2026-06-25T00:00:00Z", total: null })).toBe(false);
  });

  it("no marca legado si tiene monto total", () => {
    expect(esAlquilerLegado({ total: 180 })).toBe(false);
  });

  it("trata total 0 como sin monto", () => {
    expect(esAlquilerLegado({ total: 0 })).toBe(true);
  });

  it("es tolerante a null/undefined", () => {
    expect(esAlquilerLegado(null)).toBe(false);
    expect(esAlquilerLegado(undefined)).toBe(false);
  });
});

describe("identidadNoVerificada", () => {
  it("detecta el marcador CLIENTE MOSTRADOR", () => {
    expect(identidadNoVerificada("CLIENTE MOSTRADOR")).toBe(true);
    expect(identidadNoVerificada("  cliente mostrador ")).toBe(true);
  });

  it("considera no verificada una identidad vacía", () => {
    expect(identidadNoVerificada("")).toBe(true);
    expect(identidadNoVerificada(null)).toBe(true);
  });

  it("acepta identidades reales", () => {
    expect(identidadNoVerificada("BARBARA JIMENEZ")).toBe(false);
  });
});
