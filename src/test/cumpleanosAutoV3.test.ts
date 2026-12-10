import { describe, expect, it } from "vitest";
const { parseCumpleAuto, destinatarioCoincide, registroAutomaticoPermitido } = await import("../../supabase/functions/_shared/cumpleanos-auto.ts");

const ACTOR = "11111111-1111-4111-8111-111111111111";
const base = { habilitado: true, inicio_at: "2026-12-10T00:00:00Z", actor_id: ACTOR, contactos_qa: [77698459] };
const ahora = new Date("2026-12-11T00:00:00Z");
const g = (o: any = {}) => ({ procedenciaVerificada: true, habilitado: true, correlacionOk: true, identidadOk: true, destinatarioOk: true, respuesta1: "15/08", respuesta2: "15/08", ...o });

describe("Comercial V3 · control automático (fail-closed)", () => {
  it("sin configuración está apagado", () => expect(parseCumpleAuto(null, ahora).activo).toBe(false));
  it("habilitado=false está apagado", () => expect(parseCumpleAuto({ ...base, habilitado: false }, ahora).activo).toBe(false));
  it("sin lista de contactos QA no se activa (nunca clientes reales en general)", () => expect(parseCumpleAuto({ ...base, contactos_qa: [] }, ahora).activo).toBe(false));
  it("corte futuro no se activa", () => expect(parseCumpleAuto({ ...base, inicio_at: "2027-01-01T00:00:00Z" }, ahora).activo).toBe(false));
  it("registro automático apagado por defecto", () => expect(parseCumpleAuto(base, ahora)).toMatchObject({ activo: true, registroAutomatico: false, vigenciaHoras: 48 }));
});

describe("Comercial V3 · destinatario", () => {
  it("mismo celular en formatos distintos coincide", () => expect(destinatarioCoincide("916533047", "+51 916 533 047")).toBe(true));
  it("celular distinto no coincide", () => expect(destinatarioCoincide("916533047", "+51987987654")).toBe(false));
  it("sin teléfono en Kommo no coincide", () => expect(destinatarioCoincide("916533047", null)).toBe(false));
});

describe("Comercial V3 · registro sin intervención", () => {
  it("todas las garantías: se registra", () => expect(registroAutomaticoPermitido(g())).toBe(true));
  it("el UUID solo no basta: destinatario distinto va a revisión", () => expect(registroAutomaticoPermitido(g({ destinatarioOk: false }))).toBe(false));
  it("respuesta editada entre lecturas va a revisión", () => expect(registroAutomaticoPermitido(g({ respuesta2: "16/08" }))).toBe(false));
  it("sin procedencia verificable del mensaje va a revisión", () => expect(registroAutomaticoPermitido(g({ procedenciaVerificada: false }))).toBe(false));
  it("hoy Kommo no permite verificar procedencia: registro automático deshabilitado", async () => {
    const m = await import("../../supabase/functions/_shared/cumpleanos-auto.ts");
    expect(m.PROCEDENCIA_MENSAJE_VERIFICABLE).toBe(false);
  });
  it("sin habilitación expresa va a revisión", () => expect(registroAutomaticoPermitido(g({ habilitado: false }))).toBe(false));
});

describe("Comercial V3 · revalidación del alcance QA antes de lanzar", async () => {
  const { alcanceQAVigente } = await import("../../supabase/functions/_shared/cumpleanos-auto.ts");
  const rec = "2026-12-10T12:00:00Z";
  it("control vigente con el contacto en la lista permite lanzar", () => expect(alcanceQAVigente(base, 77698459, rec, ahora)).toBe(true));
  it("control apagado entre la creación y el lanzamiento bloquea", () => expect(alcanceQAVigente({ ...base, habilitado: false }, 77698459, rec, ahora)).toBe(false));
  it("contacto retirado de la lista QA bloquea", () => expect(alcanceQAVigente({ ...base, contactos_qa: [1] }, 77698459, rec, ahora)).toBe(false));
  it("corte movido después de la devolución bloquea", () => expect(alcanceQAVigente({ ...base, inicio_at: "2026-12-10T18:00:00Z" }, 77698459, rec, ahora)).toBe(false));
});
