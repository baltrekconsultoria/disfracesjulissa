import { describe, it, expect } from "vitest";
import { evaluarElegibilidad, evaluarEstadosContrato } from "../../supabase/functions/_shared/elegibilidad-envio";
import { filtrarElegibles, procesarLote } from "../../supabase/functions/_shared/envio-cola";
import { fechaNegocioAKommoEpoch, fechaNegocioTexto } from "../../supabase/functions/_shared/fechas-kommo";
import { buildResumenContrato } from "../../supabase/functions/_shared/contrato-lead";
import { etiquetaEnvio, mensajeEnvio } from "@/lib/kommoEnvioEtiqueta";

/** Admin falso mínimo: alquileres por contrato + kommo_envios por id. */
function fakeAdmin(alquileres: { numero_contrato: string; estado: string }[], envios: Record<string, any>) {
  const updates: any[] = [];
  const from = (tabla: string) => {
    const filtros: Record<string, any> = {};
    const q: any = {
      select: () => q,
      in: (c: string, v: any[]) => { filtros[c] = v; return q; },
      eq: (c: string, v: any) => { filtros[c] = v; return q; },
      update: (p: any) => { updates.push({ tabla, p }); return q; },
      maybeSingle: async () => ({ data: tabla === "kommo_envios" ? envios[filtros.id] ?? null : null, error: null }),
      then: (res: any) => res({
        data: tabla === "alquileres" ? alquileres.filter((a) => (filtros.numero_contrato ?? []).includes(a.numero_contrato)) : [],
        error: null,
      }),
    };
    return q;
  };
  return { from, updates };
}

describe("elegibilidad por estado del contrato", () => {
  it("todos anulados → no se envía", () => {
    expect(evaluarEstadosContrato(["anulado", "anulado"])).toMatchObject({ ok: false, code: "CONTRACT_ANNULLED" });
  });
  it("contrato activo → elegible", () => {
    expect(evaluarEstadosContrato(["activo", "reservado"])).toEqual({ ok: true });
  });
  it("mixto → revisión", () => {
    expect(evaluarEstadosContrato(["activo", "anulado"])).toMatchObject({ ok: false, code: "CONTRACT_STATE_MIXED" });
  });
  it("sin alquileres → revisión", () => {
    expect(evaluarEstadosContrato([])).toMatchObject({ ok: false, code: "MANUAL_REVIEW" });
  });
  it("exclusión persistente no_enviar gana sobre un contrato activo", () => {
    expect(evaluarElegibilidad(["activo"], { no_enviar: { motivo: "PRUEBA" } })).toMatchObject({ ok: false, code: "SEND_EXCLUDED" });
  });
});

describe("selector y defensa previa al claim", () => {
  it("anulado con reintentable=true queda fuera del selector", async () => {
    const admin = fakeAdmin([{ numero_contrato: "000649", estado: "anulado" }, { numero_contrato: "000700", estado: "activo" }], {});
    const ids = await filtrarElegibles(admin, [
      { id: "a", numero_contrato: "000649", respuesta: {} },
      { id: "b", numero_contrato: "000700", respuesta: {} },
    ], 10);
    expect(ids).toEqual(["b"]);
  });
  it("anulado nunca se reclama, ni en manual_controlado", async () => {
    const admin = fakeAdmin([{ numero_contrato: "000649", estado: "anulado" }], { x: { numero_contrato: "000649", respuesta: {} } });
    const r = await procesarLote(admin, ["x"], { modo: "manual_controlado" });
    expect(r[0]).toMatchObject({ ok: false, skipped: true, code: "CONTRACT_ANNULLED" });
    expect(admin.updates).toHaveLength(0);
  });
  it("mixto nunca se reclama", async () => {
    const admin = fakeAdmin([{ numero_contrato: "000701", estado: "activo" }, { numero_contrato: "000701", estado: "anulado" }], { y: { numero_contrato: "000701", respuesta: {} } });
    const r = await procesarLote(admin, ["y"]);
    expect(r[0].code).toBe("CONTRACT_STATE_MIXED");
    expect(admin.updates).toHaveLength(0);
  });
});

describe("textos de estado", () => {
  it("enviado → Enviado a Kommo", () => {
    expect(etiquetaEnvio({ estado: "enviado_kommo", reintentable: false, intentos: 1 }).texto).toBe("Enviado a Kommo");
  });
  it("error congelado → Requiere revisión", () => {
    expect(etiquetaEnvio({ estado: "error", reintentable: false, intentos: 1 }).texto).toBe("Requiere revisión");
  });
  it("intentos agotados → Reintentos agotados", () => {
    expect(etiquetaEnvio({ estado: "error", reintentable: true, intentos: 5 }).texto).toBe("Reintentos agotados");
  });
  it("elegible → Habilitado para reintento", () => {
    expect(etiquetaEnvio({ estado: "error", reintentable: true, intentos: 2 }).texto).toBe("Habilitado para reintento");
  });
  it("mensaje congelado no promete reintento automático", () => {
    const m = mensajeEnvio({ estado: "error", reintentable: false, mensaje_usuario: "Kommo no respondió correctamente. Se reintentará automáticamente." });
    expect(m).not.toMatch(/autom/i);
    expect(m).toMatch(/Requiere revisión/);
  });
});

describe("fechas de las notas", () => {
  it("2026-10-28T00:00:00Z → 28/10/2026", () => {
    expect(fechaNegocioTexto("2026-10-28T00:00:00Z")).toBe("28/10/2026");
  });
  it("fin de mes y de año sin desfase", () => {
    expect(fechaNegocioTexto("2026-10-31T00:00:00+00:00")).toBe("31/10/2026");
    expect(fechaNegocioTexto("2026-12-31T00:00:00Z")).toBe("31/12/2026");
    expect(fechaNegocioTexto("2027-01-01")).toBe("01/01/2027");
  });
  it("la nota usa fecha calendario sin hora", () => {
    const nota = buildResumenContrato({
      numeroContrato: "000648", clienteId: null, clienteNombre: "X", clienteDni: null, clienteTelefono: null,
      total: 10, disfraces: [], fechaRecoge: "2026-10-28T00:00:00+00:00", fechaDevuelve: "2026-10-31T00:00:00+00:00", alquilerIds: [],
    }, "ACEPTADO");
    expect(nota).toContain("Recoge: 28/10/2026  |  Devuelve: 31/10/2026");
    expect(nota).not.toMatch(/p\. m\./);
  });
  it("campos date de Kommo siguen a las 00:00 Lima (delta 0)", () => {
    expect(fechaNegocioAKommoEpoch("2026-10-28T00:00:00Z")).toBe(Date.UTC(2026, 9, 28, 5) / 1000);
  });
});
