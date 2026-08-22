import { describe, it, expect } from "vitest";
import { fmtFechaCalendario, fechaCalendarioISO } from "@/lib/fechas";

describe("fmtFechaCalendario", () => {
  it("no desplaza la fecha en ISO UTC medianoche (contrato 000385)", () => {
    expect(fmtFechaCalendario("2026-08-28T00:00:00Z")).toBe("28/08/2026");
    expect(fmtFechaCalendario("2026-08-31T00:00:00Z")).toBe("31/08/2026");
  });

  it("no desplaza la fecha del contrato 000383 (BOWSER)", () => {
    expect(fmtFechaCalendario("2026-08-22T00:00:00Z")).toBe("22/08/2026");
    expect(fmtFechaCalendario("2026-08-24T00:00:00Z")).toBe("24/08/2026");
  });

  it("acepta el valor plano de un input type=date", () => {
    expect(fmtFechaCalendario("2026-08-28")).toBe("28/08/2026");
  });

  it("acepta ISO con offset y microsegundos", () => {
    expect(fmtFechaCalendario("2026-01-05T00:00:00.000+00:00")).toBe("05/01/2026");
  });

  it("devuelve el fallback para nulos y vacíos", () => {
    expect(fmtFechaCalendario(null)).toBe("—");
    expect(fmtFechaCalendario(undefined)).toBe("—");
    expect(fmtFechaCalendario("")).toBe("—");
    expect(fmtFechaCalendario("texto invalido")).toBe("—");
  });
});

describe("fechaCalendarioISO", () => {
  it("extrae YYYY-MM-DD sin shift", () => {
    expect(fechaCalendarioISO("2026-08-28T00:00:00Z")).toBe("2026-08-28");
    expect(fechaCalendarioISO("2026-08-28")).toBe("2026-08-28");
  });

  it("devuelve vacío cuando no hay fecha", () => {
    expect(fechaCalendarioISO(null)).toBe("");
    expect(fechaCalendarioISO("")).toBe("");
  });
});
