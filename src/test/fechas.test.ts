import { describe, it, expect } from "vitest";
import { fmtFechaCalendario, fechaCalendarioISO, hoyNegocioISO, sumarDiasCalendario } from "@/lib/fechas";

describe("fmtFechaCalendario", () => {
  it("no desplaza la fecha en ISO UTC medianoche (contrato 000385)", () => {
    expect(fmtFechaCalendario("2026-08-28T00:00:00Z")).toBe("28/08/2026");
    expect(fmtFechaCalendario("2026-08-31T00:00:00Z")).toBe("31/08/2026");
  });

  it("no desplaza la fecha del contrato 000383 (BOWSER)", () => {
    expect(fmtFechaCalendario("2026-08-22T00:00:00Z")).toBe("22/08/2026");
    expect(fmtFechaCalendario("2026-08-24T00:00:00Z")).toBe("24/08/2026");
  });

  it("mantiene salida y devolución del contrato 000456 / DJ-000604", () => {
    expect(fmtFechaCalendario("2026-09-18T00:00:00+00:00")).toBe("18/09/2026");
    expect(fmtFechaCalendario("2026-09-21T00:00:00+00:00")).toBe("21/09/2026");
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

describe("hoyNegocioISO (America/Lima)", () => {
  it("2026-08-25T00:30:00Z => 2026-08-24 (19:30 en Lima)", () => {
    expect(hoyNegocioISO(new Date("2026-08-25T00:30:00Z"))).toBe("2026-08-24");
  });

  it("2026-08-25T04:59:59Z => 2026-08-24 (23:59:59 en Lima)", () => {
    expect(hoyNegocioISO(new Date("2026-08-25T04:59:59Z"))).toBe("2026-08-24");
  });

  it("2026-08-25T05:00:00Z => 2026-08-25 (00:00 en Lima)", () => {
    expect(hoyNegocioISO(new Date("2026-08-25T05:00:00Z"))).toBe("2026-08-25");
  });
});

describe("sumarDiasCalendario", () => {
  it("suma 1 día sin shift", () => {
    expect(sumarDiasCalendario("2026-08-24", 1)).toBe("2026-08-25");
  });

  it("cruza fin de mes", () => {
    expect(sumarDiasCalendario("2026-08-31", 1)).toBe("2026-09-01");
  });

  it("cruza fin de año y acepta 0 días", () => {
    expect(sumarDiasCalendario("2026-12-31", 1)).toBe("2027-01-01");
    expect(sumarDiasCalendario("2026-08-25", 0)).toBe("2026-08-25");
  });

  it("devuelve vacío si la fecha no es válida", () => {
    expect(sumarDiasCalendario("", 1)).toBe("");
  });
});

import { rangoFechasLima } from "@/lib/fechas";
describe("rangoFechasLima", () => {
  it("un día en Lima va de 05:00Z a 05:00Z del día siguiente", () => {
    expect(rangoFechasLima("2026-10-24", "2026-10-24")).toEqual({ desde: "2026-10-24T05:00:00.000Z", hastaExclusivo: "2026-10-25T05:00:00.000Z" });
  });
  it("cruza fin de mes e invierte rangos al revés", () => {
    expect(rangoFechasLima("2026-10-31", "2026-10-01")).toEqual({ desde: "2026-10-01T05:00:00.000Z", hastaExclusivo: "2026-11-01T05:00:00.000Z" });
  });
  it("devuelve null con fechas vacías", () => {
    expect(rangoFechasLima("", "2026-10-01")).toBeNull();
  });
});
