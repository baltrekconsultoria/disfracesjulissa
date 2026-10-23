// FASE 2F-5F.6F · Control del piloto en PostgreSQL (app_internal_config).
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import {
  CLAVE_CONTROL_PILOTO,
  parseControlPiloto,
  controlPermiteEvento,
  controlPermiteAlta,
  marcarConsumida,
} from "../../supabase/functions/_shared/piloto-inbound";

const FN = readFileSync("supabase/functions/kommo-process-inbound/index.ts", "utf8");
const DIAG = readFileSync("supabase/functions/kommo-process-inbound/diagnostic.ts", "utf8");
const SHARED = readFileSync("supabase/functions/_shared/piloto-inbound.ts", "utf8");

const LEAD = 64623249;
const EV = "5258b262-badc-46e5-adeb-556d942de840";
const AHORA = new Date("2026-10-23T18:00:00Z");
const reg = (over: Record<string, unknown> = {}) => JSON.stringify({
  habilitado: true, lead_id: String(LEAD), evento_id: EV,
  alta_automatica: false, expira_at: "2026-10-30T23:59:59-05:00", consumida_at: null, ...over,
});

describe("2F-5F.6F · estados cerrados por defecto", () => {
  it("configuración ausente → cerrado", () => {
    const c = parseControlPiloto(null, AHORA);
    expect(c).toEqual({ modo: "apagado", motivo: "sin_registro" });
    expect(controlPermiteEvento(c, LEAD, EV)).toBe(false);
    expect(controlPermiteAlta(c, LEAD, EV, LEAD)).toBe(false);
  });
  it("piloto apagado (habilitado=false) → cerrado aunque todo lo demás sea válido", () => {
    const c = parseControlPiloto(reg({ habilitado: false, alta_automatica: true }), AHORA);
    expect(c).toEqual({ modo: "apagado", motivo: "deshabilitado" });
    expect(controlPermiteAlta(c, LEAD, EV, LEAD)).toBe(false);
  });
  it("autorización vencida → cerrado", () => {
    const c = parseControlPiloto(reg({ expira_at: "2026-10-23T13:00:00-05:00" }), AHORA);
    expect(c).toEqual({ modo: "apagado", motivo: "expirada" });
    expect(controlPermiteEvento(c, LEAD, EV)).toBe(false);
  });
  it("autorización consumida → cerrado permanentemente", () => {
    const c = parseControlPiloto(reg({ consumida_at: "2026-10-23T18:05:00Z" }), AHORA);
    expect(c).toEqual({ modo: "apagado", motivo: "consumida" });
    expect(controlPermiteAlta(c, LEAD, EV, LEAD)).toBe(false);
  });
  it("fallo de PostgreSQL → procesamiento cerrado (503) y diagnóstico cerrado", () => {
    expect(FN).toContain("if (!ctl.ok) return json(503");
    expect(FN).toContain("Control del piloto no legible");
    expect(DIAG).toContain("autorizacion: 'error_lectura'");
  });
});

describe("2F-5F.6F · autorización vigente", () => {
  const vigente = parseControlPiloto(reg(), AHORA);
  const vigenteAlta = parseControlPiloto(reg({ alta_automatica: true }), AHORA);
  it("piloto activo con alta apagada: procesa el evento exacto, nunca crea cliente", () => {
    expect(vigente.modo).toBe("piloto");
    expect(controlPermiteEvento(vigente, LEAD, EV)).toBe(true);
    expect(controlPermiteAlta(vigente, LEAD, EV, LEAD)).toBe(false);
  });
  it("Lead incorrecto → no autoriza", () => {
    expect(controlPermiteEvento(vigente, LEAD + 1, EV)).toBe(false);
    expect(controlPermiteAlta(vigenteAlta, LEAD + 1, EV, LEAD + 1)).toBe(false);
  });
  it("UUID de evento incorrecto → no autoriza", () => {
    const otro = "5258b262-badc-46e5-adeb-556d942de841";
    expect(controlPermiteEvento(vigente, LEAD, otro)).toBe(false);
    expect(controlPermiteAlta(vigenteAlta, LEAD, otro, LEAD)).toBe(false);
  });
  it("alta autorizada únicamente para el evento exacto con Lead remoto confirmado", () => {
    expect(controlPermiteAlta(vigenteAlta, LEAD, EV, LEAD)).toBe(true);
    expect(controlPermiteAlta(vigenteAlta, LEAD, EV, LEAD + 1)).toBe(false); // remoto distinto
    expect(controlPermiteAlta(vigenteAlta, LEAD, EV, null)).toBe(false);
  });
});

describe("2F-5F.6F · concurrencia y consumo", () => {
  it("dos solicitudes concurrentes: claim atómico del evento + CAS sobre el control", () => {
    expect(FN).toContain(".in('estado', ['pendiente', 'error'])");
    expect(FN).toContain(".eq('value', rawPrevio)"); // consumo CAS
    // Revalidación fresca antes del claim y antes del alta (tres lecturas por solicitud).
    expect(FN.match(/await leerControlPiloto\(admin\)/g)!.length).toBeGreaterThanOrEqual(3);
  });
  it("marcarConsumida es de un solo uso", () => {
    const una = marcarConsumida(reg(), AHORA);
    expect(una).not.toBeNull();
    expect(JSON.parse(una!).consumida_at).toBe(AHORA.toISOString());
    expect(marcarConsumida(una!, AHORA)).toBeNull(); // ya consumida
    expect(marcarConsumida("no-json", AHORA)).toBeNull();
  });
});

describe("2F-5F.6F · sin rutas alternativas ni redespliegue", () => {
  it("los secretos antiguos ya no autorizan nada en el procesador", () => {
    expect(FN).not.toContain("KOMMO_INBOUND_PILOTO_ACTIVO");
    expect(FN).not.toContain("KOMMO_INBOUND_PILOTO_LEAD_ID");
    expect(FN).not.toContain("KOMMO_INBOUND_ALTA_AUTOMATICA");
    expect(DIAG).not.toContain("KOMMO_INBOUND_PILOTO");
  });
  it("la autorización se lee en cada solicitud: desactivar no exige redesplegar", () => {
    expect(FN).toContain("await leerControlPiloto(admin);");
    expect(SHARED).toContain("CLAVE_CONTROL_PILOTO = 'kommo_piloto_inbound'");
  });
  it("operador no autorizado: authorize sigue exigiendo sesión y permiso antes de todo", () => {
    expect(FN).toContain("await authorize(req, 'alquileres', 'write')");
    expect(DIAG).toContain("authorizeAdmin(req)");
    expect(DIAG.indexOf("authorizeAdmin(req)")).toBeLessThan(DIAG.indexOf("loadControl()"));
  });
  it("clave reservada propia, sin tocar claims existentes", () => {
    expect(CLAVE_CONTROL_PILOTO).toBe("kommo_piloto_inbound");
  });
});
