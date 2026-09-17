import { describe, it, expect, beforeEach } from "vitest";
import {
  readAlquilerDraft, saveAlquilerDraft, clearAlquilerDraft,
  readScopedDraft, saveScopedDraft, clearScopedDraft,
  scopedKey, expirado, DRAFT_TTL_MS,
} from "@/hooks/useAlquilerDraft";

const USER = "u1";
const V2_KEY = `alquiler_draft_v2_${USER}`;

const disfraz = { id: "d1", sku: "DJ-000001", nombre: "PONY", talla: "M" };

beforeEach(() => {
  localStorage.clear();
});

describe("borrador del asistente de alquiler", () => {
  it("persiste los campos nuevos (lead, entrega ahora, total manual)", () => {
    saveAlquilerDraft(USER, {
      step: 4,
      disfraces: [disfraz],
      cliente: { id: "c1", nombre: "ANA" },
      form: { total: "150" },
      entregaAhora: true,
      kommoLeadInput: "998877",
      totalEditadoManual: true,
    });
    const d = readAlquilerDraft(USER);
    expect(d?.entregaAhora).toBe(true);
    expect(d?.kommoLeadInput).toBe("998877");
    expect(d?.totalEditadoManual).toBe(true);
    expect(d?.step).toBe(4);
    expect(d?.resumen.disfraces).toHaveLength(1);
  });

  it("lee borradores antiguos sin los campos nuevos (migración v2)", () => {
    localStorage.setItem(V2_KEY, JSON.stringify({
      step: 3,
      disfraces: [disfraz],
      cliente: { id: "c1", nombre: "ANA" },
      form: { total: "90" },
      savedAt: new Date().toISOString(),
    }));
    const d = readAlquilerDraft(USER);
    expect(d?.entregaAhora).toBe(false);
    expect(d?.kommoLeadInput).toBe("");
    // total presente en un draft antiguo ⇒ se respeta como editado a mano
    expect(d?.totalEditadoManual).toBe(true);
  });

  it("descarta el borrador vencido por TTL", () => {
    const viejo = new Date(Date.now() - DRAFT_TTL_MS - 1000).toISOString();
    localStorage.setItem(V2_KEY, JSON.stringify({
      step: 2, disfraces: [disfraz], cliente: null, form: {}, savedAt: viejo,
    }));
    expect(readAlquilerDraft(USER)).toBeNull();
    expect(localStorage.getItem(V2_KEY)).toBeNull();
  });

  it("expirado() distingue recientes de vencidos", () => {
    expect(expirado(new Date().toISOString())).toBe(false);
    expect(expirado(new Date(Date.now() - DRAFT_TTL_MS - 1).toISOString())).toBe(true);
    expect(expirado(null)).toBe(false);
  });

  it("clearAlquilerDraft borra el borrador", () => {
    saveAlquilerDraft(USER, { step: 1, disfraces: [disfraz], cliente: null, form: {} });
    clearAlquilerDraft(USER);
    expect(readAlquilerDraft(USER)).toBeNull();
  });
});

describe("borradores con ámbito (contrato definitivo / entrega)", () => {
  it("aísla por ámbito, contrato y usuario", () => {
    saveScopedDraft("finalize_000100", USER, { step: 3, form: { total: "50" } });
    saveScopedDraft("recibi_000100", USER, { garantiaDoc: "12345678" });
    saveScopedDraft("finalize_000200", USER, { step: 2, form: { total: "70" } });

    expect(readScopedDraft<any>("finalize_000100", USER)?.data.form.total).toBe("50");
    expect(readScopedDraft<any>("recibi_000100", USER)?.data.garantiaDoc).toBe("12345678");
    expect(readScopedDraft<any>("finalize_000200", USER)?.data.step).toBe(2);
    expect(readScopedDraft("finalize_000100", "otro")).toBeNull();
    expect(readScopedDraft("finalize_000999", USER)).toBeNull();
  });

  it("devuelve la marca de tiempo del guardado", () => {
    const savedAt = saveScopedDraft("recibi_000300", USER, { garantiaMonto: "20" });
    expect(readScopedDraft("recibi_000300", USER)?.savedAt).toBe(savedAt);
  });

  it("descarta el borrador con ámbito vencido", () => {
    const key = scopedKey("recibi_000400", USER);
    localStorage.setItem(key, JSON.stringify({
      data: { garantiaDoc: "X" },
      savedAt: new Date(Date.now() - DRAFT_TTL_MS - 1000).toISOString(),
    }));
    expect(readScopedDraft("recibi_000400", USER)).toBeNull();
    expect(localStorage.getItem(key)).toBeNull();
  });

  it("clearScopedDraft borra solo su ámbito", () => {
    saveScopedDraft("finalize_000500", USER, { step: 4, form: {} });
    saveScopedDraft("recibi_000500", USER, { garantiaDoc: "Y" });
    clearScopedDraft("finalize_000500", USER);
    expect(readScopedDraft("finalize_000500", USER)).toBeNull();
    expect(readScopedDraft("recibi_000500", USER)).not.toBeNull();
  });

  it("tolera contenido corrupto", () => {
    localStorage.setItem(scopedKey("recibi_000600", USER), "{no-json");
    expect(readScopedDraft("recibi_000600", USER)).toBeNull();
  });
});
