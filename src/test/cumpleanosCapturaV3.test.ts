import { describe, expect, it } from "vitest";
const { parsearRespuestaCumpleanos, evaluarRespuesta, CAMPO_SOLICITUD, CAMPO_RESPUESTA, CAMPO_ACUSE } = await import("../../supabase/functions/kommo-cumpleanos-prueba/captura.ts");

const U1 = "11111111-1111-4111-8111-111111111111";
const U2 = "22222222-2222-4222-8222-222222222222";
const sol = (over: any = {}) => ({ id: U1, cliente_id: "c", kommo_contact_id: 77, kommo_lead_id: 5, estado: "bot_iniciado", vence_at: "2099-01-01T00:00:00Z", bot_iniciado_at: "2026-12-10T00:00:00Z", ...over });
const snap = (over: any = {}) => ({ solicitud: U1, acuse: U1, respuesta: "15/08", contactoPrincipal: 77, contactoMotivo: "principal", ...over });

describe("Comercial V3 · parseo de respuesta", () => {
  it("15/08 es válida", () => expect(parsearRespuestaCumpleanos("15/08")).toEqual({ tipo: "fecha", dia: 15, mes: 8 }));
  it("29/02 es válida", () => expect(parsearRespuestaCumpleanos(" 29-2 ")).toEqual({ tipo: "fecha", dia: 29, mes: 2 }));
  it("31/04 es inválida", () => expect(parsearRespuestaCumpleanos("31/04").tipo).toBe("invalida"));
  it("OMITIR es rechazo voluntario", () => expect(parsearRespuestaCumpleanos("omitir").tipo).toBe("omitir"));
  it("texto libre es inválido", () => expect(parsearRespuestaCumpleanos("el 15 de agosto").tipo).toBe("invalida"));
});

describe("Comercial V3 · correlación", () => {
  it("usa los campos de Lead aprobados", () => expect([CAMPO_SOLICITUD, CAMPO_RESPUESTA, CAMPO_ACUSE]).toEqual([3914877, 3914879, 3914881]));
  it("respuesta correlacionada queda como candidata con su fecha", () => expect(evaluarRespuesta(sol(), snap(), 77)).toEqual({ ok: true, tipo: "fecha", dia: 15, mes: 8 }));
  it("UUID incorrecto se rechaza", () => expect(evaluarRespuesta(sol(), snap({ solicitud: U2 }), 77)).toMatchObject({ ok: false, code: "uuid_incorrecto" }));
  it("respuesta antigua (acuse de otra solicitud) no se acepta", () => expect(evaluarRespuesta(sol(), snap({ acuse: U2 }), 77)).toMatchObject({ ok: false, code: "correlacion_no_acreditada" }));
  it("solicitud vencida se rechaza", () => expect(evaluarRespuesta(sol({ vence_at: "2000-01-01T00:00:00Z" }), snap(), 77)).toMatchObject({ code: "vencida", terminal: true }));
  it("identidad inconsistente se rechaza", () => expect(evaluarRespuesta(sol(), snap({ contactoPrincipal: 99 }), 77)).toMatchObject({ code: "identidad_inconsistente" }));
  it("fecha 31/04 se rechaza aunque esté correlacionada", () => expect(evaluarRespuesta(sol(), snap({ respuesta: "31/04" }), 77)).toMatchObject({ code: "fecha_invalida" }));
  it("sin respuesta aún sigue esperando", () => expect(evaluarRespuesta(sol(), snap({ respuesta: null }), 77)).toMatchObject({ code: "sin_respuesta", terminal: false }));
  it("respuesta duplicada: una solicitud ya consumida no se reevalúa", () => expect(evaluarRespuesta(sol({ estado: "respuesta_candidata" }), snap(), 77)).toMatchObject({ code: "estado_cambiado" }));
});
