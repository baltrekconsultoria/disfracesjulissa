import { describe, expect, it } from "vitest";
const { parseCumpleAuto, destinatarioCoincide, registroAutomaticoPermitido, alcanceDevolucionVigente, mensajeriaLocalVigente, schedulerCumpleHabilitado } = await import("../../supabase/functions/_shared/cumpleanos-auto.ts");

const ACTOR = "11111111-1111-4111-8111-111111111111";
const OUTBOX = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const base = { habilitado: true, modo: "qa", inicio_at: "2026-12-10T00:00:00Z", actor_id: ACTOR, contactos_qa: [77698459], outbox_qa_id: OUTBOX, whatsapp_ventana_hasta: "2026-12-11T01:00:00Z" };
const plantilla = { plantilla_waba_id: 145931, fuente_whatsapp_id: 31554 };
const ahora = new Date("2026-12-11T00:00:00Z");
const rec = "2026-12-10T12:00:00Z";
const alcance = (config: any = base, contacto = 77698459, outboxId = OUTBOX, recepcionAt = rec) =>
  alcanceDevolucionVigente(config, { contacto, outboxId, recepcionAt }, ahora);
const g = (o: any = {}) => ({ procedenciaVerificada: true, habilitado: true, correlacionOk: true, identidadOk: true, destinatarioOk: true, respuesta1: "15/08", respuesta2: "15/08", ...o });

describe("Comercial V3 · control automático (fail-closed)", () => {
  it("sin configuración está apagado", () => expect(parseCumpleAuto(null, ahora).activo).toBe(false));
  it("habilitado=false está apagado", () => expect(parseCumpleAuto({ ...base, habilitado: false }, ahora).activo).toBe(false));
  it("sin modo explícito no se activa", () => expect(parseCumpleAuto({ ...base, modo: undefined }, ahora).activo).toBe(false));
  it("QA sin devolución exacta no se activa", () => expect(parseCumpleAuto({ ...base, outbox_qa_id: undefined }, ahora).activo).toBe(false));
  it("QA exige exactamente un contacto autorizado", () => expect(parseCumpleAuto({ ...base, contactos_qa: [77698459, 1] }, ahora).activo).toBe(false));
  it("operativo no depende de una lista QA, pero exige plantilla aprobada configurable", () => expect(parseCumpleAuto({ habilitado: true, modo: "operativo", inicio_at: base.inicio_at, actor_id: ACTOR, ...plantilla }, ahora)).toMatchObject({ activo: true, modo: "operativo", registroAutomatico: false }));
  it("operativo sin plantilla o con otro canal queda apagado", () => {
    expect(parseCumpleAuto({ habilitado: true, modo: "operativo", inicio_at: base.inicio_at, actor_id: ACTOR }, ahora).activo).toBe(false);
    expect(parseCumpleAuto({ habilitado: true, modo: "operativo", inicio_at: base.inicio_at, actor_id: ACTOR, ...plantilla, fuente_whatsapp_id: 1 }, ahora).activo).toBe(false);
  });
  it("ventana vencida permite capturar, pero no autoriza otro envío; ambigua o mayor de 24 h apaga", () => {
    const vencida = parseCumpleAuto({ ...base, whatsapp_ventana_hasta: "2026-12-10T23:00:00Z" }, ahora);
    expect(vencida.activo).toBe(true);
    if (vencida.activo) expect(mensajeriaLocalVigente(vencida, ahora)).toBe(false);
    expect(parseCumpleAuto({ ...base, whatsapp_ventana_hasta: "2026-12-12T00:00:01Z" }, ahora).activo).toBe(false);
    expect(parseCumpleAuto({ ...base, ...plantilla }, ahora).activo).toBe(false);
  });
  it("QA puede usar una plantilla del canal verificado en lugar de ventana", () => {
    const { whatsapp_ventana_hasta, ...sinVentana } = base;
    expect(parseCumpleAuto({ ...sinVentana, ...plantilla }, ahora)).toMatchObject({ activo: true, mensajeria: { tipo: "plantilla", plantillaId: 145931 } });
  });
  it("una lista vacía nunca se interpreta como modo operativo", () => expect(parseCumpleAuto({ ...base, modo: "operativo", contactos_qa: [], outbox_qa_id: undefined }, ahora).activo).toBe(false));
  it("registro automático solicitado apaga toda la configuración", () => expect(parseCumpleAuto({ ...base, registro_automatico: true }, ahora).activo).toBe(false));
  it("corte futuro no se activa", () => expect(parseCumpleAuto({ ...base, inicio_at: "2027-01-01T00:00:00Z" }, ahora).activo).toBe(false));
  it("solo admite la plantilla aprobada 145931", () => expect(parseCumpleAuto({ ...base, ...plantilla, plantilla_waba_id: 145999 }, ahora).activo).toBe(false));
  it("la programación exige habilitación expresa y el cron horario preparado", () => {
    expect(schedulerCumpleHabilitado({ habilitado: true, cron: "51 * * * *" })).toBe(true);
    expect(schedulerCumpleHabilitado({ habilitado: false, cron: "51 * * * *" })).toBe(false);
    expect(schedulerCumpleHabilitado({ habilitado: true, cron: "0 * * * *" })).toBe(false);
    expect(schedulerCumpleHabilitado({ habilitado: true, cron: "*/15 * * * *" })).toBe(false);
    expect(schedulerCumpleHabilitado(null)).toBe(false);
  });
});

describe("Comercial V3 · alcance exacto y permanente", () => {
  it("QA admite su devolución y contacto exactos después del corte", () => expect(alcance()).toBe(true));
  it("QA no admite otra devolución del mismo contacto", () => expect(alcance(base, 77698459, "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb")).toBe(false));
  it("QA no admite otro contacto en la devolución exacta", () => expect(alcance(base, 1)).toBe(false));
  it("histórica anterior al corte no se procesa; el instante exacto sí", () => {
    expect(alcance(base, 77698459, OUTBOX, "2026-12-09T23:59:59Z")).toBe(false);
    expect(alcance(base, 77698459, OUTBOX, "2026-12-10T00:00:00Z")).toBe(true);
  });
  it("control apagado o corte movido bloquea antes del lanzamiento", () => {
    expect(alcance({ ...base, habilitado: false })).toBe(false);
    expect(alcance({ ...base, inicio_at: "2026-12-10T18:00:00Z" })).toBe(false);
  });
  it("operativo admite nuevas devoluciones elegibles sin lista de contactos", () => {
    const operativo = { habilitado: true, modo: "operativo", inicio_at: base.inicio_at, actor_id: ACTOR, ...plantilla };
    expect(alcance(operativo, 123, "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb")).toBe(true);
    expect(alcance(operativo, 123, OUTBOX, "2026-12-07T00:00:00Z")).toBe(false);
  });
});

describe("Comercial V3 · destinatario y registro administrativo", () => {
  it("mismo celular en formatos distintos coincide", () => expect(destinatarioCoincide("916533047", "+51 916 533 047")).toBe(true));
  it("celular distinto no coincide", () => expect(destinatarioCoincide("916533047", "+51987987654")).toBe(false));
  it("sin teléfono en Kommo no coincide", () => expect(destinatarioCoincide("916533047", null)).toBe(false));
  it("todas las garantías hipotéticas permitirían registro", () => expect(registroAutomaticoPermitido(g())).toBe(true));
  it("sin procedencia verificable nunca registra solo", () => expect(registroAutomaticoPermitido(g({ procedenciaVerificada: false }))).toBe(false));
  it("respuesta editada entre lecturas va a revisión", () => expect(registroAutomaticoPermitido(g({ respuesta2: "16/08" }))).toBe(false));
});
