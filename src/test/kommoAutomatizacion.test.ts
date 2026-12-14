import { describe, expect, it, vi } from "vitest";
import { clasificarLeadsAbiertos } from "../../supabase/functions/_shared/lead-vinculo";
import { emparejarCliente } from "../../supabase/functions/_shared/inbound";
import { adjuntarIdempotente } from "../../supabase/functions/_shared/envio-cola";
import { clasificarError, KommoError } from "../../supabase/functions/_shared/kommo";
import { interpretarDeteccionLeads, debeDetectarLead } from "@/lib/kommoLead";
import { etiquetaOrigenMatch, motivoMatchPendiente } from "@/lib/prereservas";

const P = 111;
const lead = (id: number, extra: Record<string, unknown> = {}) => ({ id, pipeline_id: P, status_id: 5, name: `L${id}`, ...extra });

describe("Fase A — detección de Leads abiertos (backend)", () => {
  it("0 leads → ninguno", () => expect(clasificarLeadsAbiertos([], P).tipo).toBe("ninguno"));
  it("1 lead abierto → unico", () => {
    const r = clasificarLeadsAbiertos([lead(1)], P);
    expect(r.tipo).toBe("unico");
    expect(r.candidatos[0].lead_id).toBe(1);
  });
  it("varios abiertos → varios (no elige)", () => expect(clasificarLeadsAbiertos([lead(1), lead(2)], P).tipo).toBe("varios"));
  it("excluye otro embudo, ganados/perdidos, cerrados y duplicados", () => {
    const r = clasificarLeadsAbiertos(
      [lead(1), lead(1), lead(2, { pipeline_id: 999 }), lead(3, { status_id: 142 }), lead(4, { status_id: 143 }), lead(5, { closed_at: 123 })],
      P,
    );
    expect(r.tipo).toBe("unico");
  });
  it("entrada inválida → ninguno", () => expect(clasificarLeadsAbiertos(null as any, P).tipo).toBe("ninguno"));
});

describe("Fase A — detección en el wizard", () => {
  it("interpreta 0/1/varios y error", () => {
    expect(interpretarDeteccionLeads({ success: true, candidatos: [] }).tipo).toBe("ninguno");
    expect(interpretarDeteccionLeads({ success: true, candidatos: [{ lead_id: 9 }] })).toMatchObject({ tipo: "unico", lead: { lead_id: 9 } });
    expect(interpretarDeteccionLeads({ success: true, candidatos: [{ lead_id: 9 }, { lead_id: 10 }] }).tipo).toBe("varios");
    expect(interpretarDeteccionLeads({ success: false }).tipo).toBe("error");
  });
  it("solo detecta con contacto y sin Lead fijado manualmente o por URL", () => {
    expect(debeDetectarLead({ contactId: 5, leadInput: "", leadDesdeUrl: false })).toBe(true);
    expect(debeDetectarLead({ contactId: null, leadInput: "", leadDesdeUrl: false })).toBe(false);
    expect(debeDetectarLead({ contactId: 5, leadInput: "123", leadDesdeUrl: false })).toBe(false);
    expect(debeDetectarLead({ contactId: 5, leadInput: "", leadDesdeUrl: true })).toBe(false);
  });
});

describe("Fase B — emparejamiento de cliente", () => {
  const vacio = { porContacto: [], porDocumento: [], porTelefono: [] };
  it("por contacto", () => expect(emparejarCliente({ ...vacio, porContacto: ["a"] })).toEqual({ ok: true, clienteId: "a", origen: "CONTACTO" }));
  it("por documento", () => expect(emparejarCliente({ ...vacio, porDocumento: ["b"] })).toMatchObject({ ok: true, origen: "DNI" }));
  it("por teléfono", () => expect(emparejarCliente({ ...vacio, porTelefono: ["c"] })).toMatchObject({ ok: true, origen: "TELEFONO" }));
  it("coincidencias consistentes", () => expect(emparejarCliente({ porContacto: ["a"], porDocumento: ["a"], porTelefono: ["a"] })).toMatchObject({ ok: true, origen: "CONTACTO" }));
  it("sin candidatos", () => expect(emparejarCliente(vacio)).toMatchObject({ ok: false, motivo: "sin_candidatos" }));
  it("varios por documento → ambiguo", () => expect(emparejarCliente({ ...vacio, porDocumento: ["a", "b"] })).toMatchObject({ ok: false, motivo: "ambiguo" }));
  it("contacto y documento apuntan a clientes distintos → conflicto", () =>
    expect(emparejarCliente({ ...vacio, porContacto: ["a"], porDocumento: ["b"] })).toMatchObject({ ok: false, motivo: "conflicto" }));
  it("teléfono compartido por varios → conflicto aunque el documento sea único", () =>
    expect(emparejarCliente({ ...vacio, porDocumento: ["a"], porTelefono: ["a", "b"] })).toMatchObject({ ok: false, motivo: "conflicto" }));
  it("etiquetas de origen y motivo en bandeja", () => {
    expect(etiquetaOrigenMatch("CONTACTO")).toBe("por contacto Kommo");
    expect(etiquetaOrigenMatch(null)).toBeNull();
    expect(motivoMatchPendiente({ match: { motivo: "conflicto", detalle: "X" } })).toBe("X");
    expect(motivoMatchPendiente({ match: { motivo: "sin_candidatos" } })).toBeNull();
  });
});

describe("Fase D — adjunto idempotente y 409", () => {
  it("ya adjunto → no repite el PUT", async () => {
    const attach = vi.fn();
    expect(await adjuntarIdempotente(attach, async () => true, "u")).toBe("ya_adjunto");
    expect(attach).not.toHaveBeenCalled();
  });
  it("adjunto normal confirmado", async () => {
    const has = vi.fn().mockResolvedValueOnce(false).mockResolvedValueOnce(true);
    expect(await adjuntarIdempotente(async () => {}, has, "u")).toBe("adjuntado");
  });
  it("409 con archivo ya adjunto → éxito idempotente", async () => {
    const has = vi.fn().mockResolvedValueOnce(false).mockResolvedValueOnce(true);
    const attach = async () => { throw Object.assign(new Error("409"), { status: 409 }); };
    expect(await adjuntarIdempotente(attach, has, "u")).toBe("adjuntado_tras_409");
  });
  it("409 sin archivo adjunto → error", async () => {
    const attach = async () => { throw Object.assign(new Error("409"), { status: 409 }); };
    await expect(adjuntarIdempotente(attach, async () => false, "u")).rejects.toThrow("409");
  });
  it("PUT aceptado sin confirmación → error", async () => {
    await expect(adjuntarIdempotente(async () => {}, async () => false, "u")).rejects.toThrow(/no aparece adjunto/);
  });
  it("409 de Files API no se reintenta indefinidamente", () => {
    const e = new KommoError("Kommo 409 en Files API (https://drive)", 409 as any);
    expect(clasificarError(e).reintentable).toBe(false);
  });
});

describe("conflicto de casillas no promete reintento", () => {
  it("se clasifica bloqueado y sin «se reintentará»", () => {
    const r = clasificarError(new KommoError("Conflicto de casillas en el lead 1 para RESERVA: el lead ya está marcado como ENTREGA. No se movió la etapa ni se modificó el lead.", 0, false));
    expect(r.reintentable).toBe(false);
    expect(r.mensajeUsuario).not.toMatch(/reintentar[áa] autom/i);
  });
});
