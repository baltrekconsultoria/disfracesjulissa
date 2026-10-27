import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import {
  parseControlPiloto, controlPermiteEvento, controlPermiteAlta, verificarLeadRemoto,
  prereservaCongelada, leadOcupadoPorOtroContrato,
} from "../../supabase/functions/_shared/piloto-inbound";
import {
  normalizarTelefonoInbound, decidirAltaCliente, emparejarCliente, decidirOrden,
} from "../../supabase/functions/_shared/inbound";
import { parseKommoWebhook } from "../../supabase/functions/_shared/kommo-webhook";

const FN = readFileSync("supabase/functions/kommo-process-inbound/index.ts", "utf8");
const MIG = readFileSync("drizzle/migrations/0001_f1_inbound_alta_segura.sql", "utf8");
const PILOTO = 64999001;
const EV = "11111111-2222-3333-4444-555555555555";
const AHORA = new Date("2026-01-01T00:00:00Z");
const reg = (over: Record<string, unknown> = {}) => JSON.stringify({
  habilitado: true, lead_id: String(PILOTO), evento_id: EV,
  alta_automatica: false, expira_at: "2099-01-01T00:00:00Z", consumida_at: null, ...over,
});
const on = parseControlPiloto(reg(), AHORA);
const onAlta = parseControlPiloto(reg({ alta_automatica: true }), AHORA);

describe("2F-5E · aislamiento del piloto", () => {
  it("1. Lead piloto autorizado: reclamable y alta posible solo con flag", () => {
    expect(on).toMatchObject({ modo: "piloto", leadId: PILOTO, eventoId: EV, alta: false });
    expect(controlPermiteEvento(on, PILOTO, EV)).toBe(true);
    expect(controlPermiteAlta(onAlta, PILOTO, EV, PILOTO)).toBe(true);
  });
  it("2. Lead no autorizado: ni se reclama ni se da de alta", () => {
    expect(controlPermiteEvento(on, 123, EV)).toBe(false);
    expect(controlPermiteAlta(onAlta, 123, EV, 123)).toBe(false);
    expect(controlPermiteAlta(onAlta, PILOTO, EV, 123)).toBe(false); // remoto distinto
    expect(FN).toContain("query.eq('kommo_lead_id', control.leadId)");
    expect(FN).toContain("omitido_piloto");
  });
  it("15. Predeterminado cerrado: sin registro válido nunca hay piloto ni altas", () => {
    const off = parseControlPiloto(null, AHORA);
    expect(off).toEqual({ modo: "apagado", motivo: "sin_registro" });
    expect(controlPermiteAlta(off, PILOTO, EV, PILOTO)).toBe(false);
    expect(controlPermiteAlta(on, PILOTO, EV, PILOTO)).toBe(false); // alta apagada en el registro
    expect(parseControlPiloto(reg({ habilitado: false }), AHORA)).toEqual({ modo: "apagado", motivo: "deshabilitado" }); // kill switch
    expect(FN).not.toContain("altaAutomaticaActiva(Deno.env");
    expect(FN).not.toContain("KOMMO_INBOUND_ALTA_AUTOMATICA"); // sin rutas desde secretos antiguos
  });
  it("registro con Lead inválido → cerrado, no reclama nada", () => {
    for (const v of ["", "abc", "-5", "0", "1.5", "99999999999999999999"]) {
      const c = parseControlPiloto(reg({ lead_id: v }), AHORA);
      expect(c).toEqual({ modo: "apagado", motivo: "registro_invalido" });
      expect(controlPermiteEvento(c, v, EV)).toBe(false);
    }
  });
  it("el Lead del cuerpo de la petición nunca autoriza", () => {
    expect(FN).toContain("CLAVE_CONTROL_PILOTO");
    expect(FN).not.toMatch(/parsed\.data\.lead/);
  });
  it("en piloto no se ejecuta el rescate global de eventos", () => {
    expect(FN).toContain("if (!automatic && control.modo === 'apagado') try {");
  });
});

describe("2F-5E · etapa, pipeline y Lead remoto", () => {
  it("14. pipeline/etapa incorrectos o Lead remoto distinto se ignoran", () => {
    expect(verificarLeadRemoto(PILOTO, { id: PILOTO, pipeline_id: 1, status_id: 8 }, 1, 8)).toEqual({ ok: true });
    expect(verificarLeadRemoto(PILOTO, { id: PILOTO, pipeline_id: 2, status_id: 8 }, 1, 8)).toEqual({ ok: false, motivo: "pipeline_distinto" });
    expect(verificarLeadRemoto(PILOTO, { id: PILOTO, pipeline_id: 1, status_id: 9 }, 1, 8)).toEqual({ ok: false, motivo: "stage_distinto" });
    expect(verificarLeadRemoto(PILOTO, { id: 5, pipeline_id: 1, status_id: 8 }, 1, 8)).toEqual({ ok: false, motivo: "lead_remoto_distinto" });
    expect(verificarLeadRemoto(PILOTO, null, 1, 8).ok).toBe(false);
    expect(verificarLeadRemoto(PILOTO, { id: PILOTO }, null, 8)).toEqual({ ok: false, motivo: "config_missing" });
  });
});

describe("2F-5E · idempotencia y concurrencia", () => {
  it("3. webhook repetido: mismo dedupe_key, upsert ignoreDuplicates", () => {
    const pairs: [string, string][] = [
      ["leads[status][0][id]", "77"], ["leads[status][0][status_id]", "8"],
      ["leads[status][0][pipeline_id]", "1"], ["leads[status][0][last_modified]", "1700000000"],
      ["account[id]", "9"],
    ];
    const a = parseKommoWebhook(pairs), b = parseKommoWebhook(pairs);
    expect(a.length).toBe(1);
    expect(a[0].dedupeKey).toBe(b[0].dedupeKey);
    expect(readFileSync("supabase/functions/kommo-inbound/index.ts", "utf8")).toContain("ignoreDuplicates: true");
  });
  it("mismo Lead con distinta fecha: el antiguo no pisa al nuevo", () => {
    expect(decidirOrden(100, 200)).toEqual({ procesar: false, motivo: "evento_fuera_de_orden" });
    expect(decidirOrden(300, 200)).toEqual({ procesar: true });
  });
  it("4. procesadores concurrentes: claim atómico + escritura compare-and-set", () => {
    expect(FN).toContain(".in('estado', ['pendiente', 'error'])");
    expect(FN).toContain("upd.eq('kommo_last_modified', previa.kommo_last_modified)");
    expect(FN).toContain("upd.is('cliente_id', null)");
    expect(FN).toContain("'23505'");
    expect(FN).not.toContain("onConflict: 'kommo_lead_id'");
  });
  it("cliente creado en paralelo: RPC con lock por contacto y relectura", () => {
    expect(MIG).toContain("pg_advisory_xact_lock(hashtextextended('cliente_contacto:'");
    expect(MIG).toContain("'resultado', 'existente'");
  });
  it("12. prereserva existente convertida nunca se reescribe", () => {
    expect(prereservaCongelada("convertida")).toBe(true);
    expect(prereservaCongelada("requiere_revision")).toBe(false);
    expect(FN).toContain("'prereserva_convertida'");
    expect(FN).toContain(".neq('estado', 'convertida')");
  });
  it("16. error sin efecto posible reintenta; efecto parcial exige conciliación", () => {
    expect(FN).toContain("const partialReview = Boolean(automatic && posibleEfectoLocal)");
    expect(FN).toContain("reintentable: !partialReview && !seAgoto");
    expect(FN).toContain("proximo_intento_at: partialReview || seAgoto ? null : proximoIntentoInbound(intentos)");
    expect(FN).toContain("if (a.error) throw new Error(a.error.message)");
  });
});

describe("2F-5E · identidad cliente", () => {
  it("5. Contact existente gana", () => {
    expect(emparejarCliente({ porContacto: ["c1"], porDocumento: [], porTelefono: [] })).toEqual({ ok: true, clienteId: "c1", origen: "CONTACTO" });
  });
  it("6. cliente existente por DNI", () => {
    expect(emparejarCliente({ porContacto: [], porDocumento: ["c2"], porTelefono: [] })).toMatchObject({ ok: true, origen: "DNI" });
  });
  it("7. DNI y teléfono apuntan a clientes distintos → conflicto", () => {
    expect(emparejarCliente({ porContacto: [], porDocumento: ["a"], porTelefono: ["b"] })).toMatchObject({ ok: false, motivo: "conflicto" });
  });
  it("8. cliente totalmente nuevo → alta con datos normalizados", () => {
    const d = decidirAltaCliente({ kommo_contact_id: 9, nombreContacto: "luis", dni: "12345678", telefono: "51987654321" });
    expect(d).toMatchObject({ crear: true, campos: { nombre: "LUIS", telefono: "+51987654321" } });
  });
  it("13. Lead ocupado por otro contrato bloquea; su propio contrato no", () => {
    expect(leadOcupadoPorOtroContrato(["000635", "000635"], null)).toEqual(["000635"]);
    expect(leadOcupadoPorOtroContrato(["000700"], "000700")).toEqual([]);
    expect(FN).toContain("motivo: 'lead_ocupado'");
    expect(FN).not.toMatch(/clientes'\)[\s\S]{0,80}kommo_lead_id/);
  });
});

describe("2F-5E · teléfonos", () => {
  it("9. peruano histórico", () => {
    for (const v of ["987654321", "51987654321", "051987654321", "+51987654321", "+51 987 654 321"]) {
      expect(normalizarTelefonoInbound(v)).toBe("+51987654321");
    }
  });
  it("10. internacional E.164 explícito", () => {
    expect(normalizarTelefonoInbound("+14155552671")).toBe("+14155552671");
    expect(normalizarTelefonoInbound("+34 612 345 678")).toBe("+34612345678");
  });
  it("11. inválidos o ambiguos → null y revisión", () => {
    for (const v of ["12345678", "4155552671", "+51123456", "+5112345678", "+123", "abc", ""]) {
      expect(normalizarTelefonoInbound(v)).toBeNull();
    }
    const d = decidirAltaCliente({ kommo_contact_id: 9, nombreContacto: "x", telefono: "12345678" });
    expect(d.crear && d.campos.telefono).toBeNull();
    expect(d.crear && d.descartados).toContain("telefono");
    expect(FN).toContain("'telefono_invalido'");
  });
});
