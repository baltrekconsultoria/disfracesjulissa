import { describe, expect, it } from "vitest";
const { parsearRespuestaCumpleanos, evaluarRespuesta, lanzamientoInciertoPorEstado } = await import("../../supabase/functions/_shared/cumpleanos-captura.ts");
const { destinoRespuestaAuto, registroAutomaticoPermitido, CODIGOS_DEVOLUCION_OMITIBLE, parseCumpleAuto } = await import("../../supabase/functions/_shared/cumpleanos-auto.ts");

// Datos sintéticos: ningún cliente, contrato ni Lead real.
const U1 = "11111111-1111-4111-8111-111111111111", U2 = "22222222-2222-4222-8222-222222222222";
const sol = (o: any = {}) => ({ id: U1, cliente_id: "c", kommo_contact_id: 77, kommo_lead_id: 5, estado: "bot_iniciado", vence_at: "2099-01-01T00:00:00Z", bot_iniciado_at: "2026-12-10T00:00:00Z", ...o });
const snap = (o: any = {}) => ({ solicitud: U1, acuse: U1, respuesta: "15/08", contactoPrincipal: 77, contactoMotivo: "principal", ...o });
const destino = (s: any, sn: any, c = 77) => destinoRespuestaAuto(evaluarRespuesta(sol(s), snap(sn), c));

describe("Comercial V3 · excepciones de respuesta (simulación)", () => {
  it("29/02 queda candidata, nunca confirmada sola", () => expect(destino({}, { respuesta: "29/02" })).toBe("respuesta_candidata"));
  it("31/04 se rechaza", () => expect(destino({}, { respuesta: "31/04" })).toBe("rechazada"));
  it("13/13 se rechaza", () => expect(parsearRespuestaCumpleanos("13/13").tipo).toBe("invalida"));
  it("OMITIR (minúsculas y punto) queda omitida", () => expect(destino({}, { respuesta: "Omitir." })).toBe("omitida"));
  it("respuesta vacía sigue esperando", () => { expect(parsearRespuestaCumpleanos("   ").tipo).toBe("vacia"); expect(destino({}, { respuesta: null })).toBeNull(); });
  it("respuesta duplicada sobre solicitud ya candidata no se reprocesa", () => expect(destino({ estado: "respuesta_candidata" }, {})).toBeNull());
  it("respuesta tardía en solicitud vencida queda vencida", () => expect(destino({ vence_at: "2000-01-01T00:00:00Z" }, {})).toBe("vencida"));
  it("UUID incorrecto se rechaza", () => expect(destino({}, { solicitud: U2 })).toBe("rechazada"));
  it("acuse de ejecución anterior se rechaza", () => expect(evaluarRespuesta(sol(), snap({ acuse: U2 }), 77)).toMatchObject({ code: "correlacion_no_acreditada" }));
  it("contacto principal o ficha distinta se rechaza", () => { expect(destino({}, { contactoPrincipal: 99 })).toBe("rechazada"); expect(destino({}, {}, 88)).toBe("rechazada"); });
});

describe("Comercial V3 · mensaje editado y procedencia", () => {
  const g = { procedenciaVerificada: true, habilitado: true, correlacionOk: true, identidadOk: true, destinatarioOk: true };
  it("edición entre lecturas impide registro automático", () => expect(registroAutomaticoPermitido({ ...g, respuesta1: "15/08", respuesta2: "16/08" })).toBe(false));
  it("dos lecturas iguales sin procedencia verificable no bastan", () => expect(registroAutomaticoPermitido({ ...g, procedenciaVerificada: false, respuesta1: "15/08", respuesta2: "15/08" })).toBe(false));
});

describe("Comercial V3 · lanzamiento incierto sin reintento", () => {
  it("red, timeout, 408, 429 y 5xx son inciertos", () => {
    for (const status of [0, 408, 429, 500, 502, 503]) expect(lanzamientoInciertoPorEstado(status)).toBe(true);
  });
  it("un rechazo 4xx confirmado no se clasifica como incierto", () => {
    for (const status of [400, 401, 403, 404, 422]) expect(lanzamientoInciertoPorEstado(status)).toBe(false);
  });
});

describe("Comercial V3 · cola y vigencia", () => {
  const base = { habilitado: true, modo: "qa", inicio_at: "2026-12-10T00:00:00Z", actor_id: U1, contactos_qa: [77], outbox_qa_id: U2, whatsapp_ventana_hasta: "2026-12-11T01:00:00Z" };
  const ahora = new Date("2026-12-11T00:00:00Z");
  it("cumpleaños existente, Lead usado y solicitud abierta no generan lanzamiento", () => {
    expect(CODIGOS_DEVOLUCION_OMITIBLE.has("cumpleanos_existente")).toBe(true);
    expect(CODIGOS_DEVOLUCION_OMITIBLE.has("lead_reutilizado")).toBe(true);
    expect(CODIGOS_DEVOLUCION_OMITIBLE.has("solicitud_abierta")).toBe(true);
  });
  it("vigencia fuera de rango apaga el control", () => expect(parseCumpleAuto({ ...base, vigencia_horas: 500 }, ahora).activo).toBe(false));
});
