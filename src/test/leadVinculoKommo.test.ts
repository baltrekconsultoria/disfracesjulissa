import { describe, expect, it } from "vitest";
import {
  contactoPrincipalInequivoco,
  evaluarLead,
  conflictoContacto,
} from "../../supabase/functions/_shared/lead-vinculo.ts";
import {
  interpretarValidacionLead,
  origenInicialCliente,
  puedeContinuarPaso2,
  sugerenciasClienteDesdeLead,
} from "@/lib/kommoLead";

const lead = (over: Record<string, unknown> = {}) => ({
  id: 62104171,
  name: "KEVIN RB",
  pipeline_id: 100,
  status_id: 9,
  _embedded: { contacts: [{ id: 76347599, is_main: true }] },
  ...over,
});

describe("contactoPrincipalInequivoco", () => {
  it("contacto principal claro → válido", () => {
    expect(contactoPrincipalInequivoco(lead())).toEqual({ ok: true, contactId: 76347599 });
  });

  it("contacto único sin marca is_main → válido", () => {
    expect(contactoPrincipalInequivoco({ _embedded: { contacts: [{ id: 5 }] } })).toEqual({ ok: true, contactId: 5 });
  });

  it("sin contactos → no_contact", () => {
    expect(contactoPrincipalInequivoco({ _embedded: { contacts: [] } })).toEqual({ ok: false, reason: "no_contact" });
    expect(contactoPrincipalInequivoco({})).toEqual({ ok: false, reason: "no_contact" });
  });

  it("varios contactos sin principal inequívoco → ambiguous_contact (nunca el primero)", () => {
    expect(contactoPrincipalInequivoco({ _embedded: { contacts: [{ id: 1 }, { id: 2 }] } }))
      .toEqual({ ok: false, reason: "ambiguous_contact" });
    expect(contactoPrincipalInequivoco({ _embedded: { contacts: [{ id: 1, is_main: true }, { id: 2, is_main: true }] } }))
      .toEqual({ ok: false, reason: "ambiguous_contact" });
  });
});

describe("evaluarLead", () => {
  it("lead válido → info completa", () => {
    const r = evaluarLead(lead(), 100);
    expect(r.valid).toBe(true);
    if (r.valid) {
      expect(r.info).toEqual({
        lead_id: 62104171,
        lead_nombre: "KEVIN RB",
        pipeline_id: 100,
        status_id: 9,
        contact_id: 76347599,
      });
    }
  });

  it("lead inexistente → lead_not_found", () => {
    expect(evaluarLead(null, 100)).toEqual({ valid: false, reason: "lead_not_found" });
  });

  it("pipeline distinto → pipeline_mismatch", () => {
    expect(evaluarLead(lead({ pipeline_id: 777 }), 100)).toEqual({ valid: false, reason: "pipeline_mismatch" });
  });

  it("sin pipeline configurado → no se valida el embudo", () => {
    expect(evaluarLead(lead({ pipeline_id: 777 }), null).valid).toBe(true);
  });

  it("lead sin contacto → no_contact", () => {
    expect(evaluarLead(lead({ _embedded: { contacts: [] } }), 100)).toEqual({ valid: false, reason: "no_contact" });
  });
});

describe("conflictoContacto", () => {
  it("cliente sin contacto → sin conflicto", () => {
    expect(conflictoContacto(null, 76347599, 62104171)).toBeNull();
  });

  it("mismo contacto → sin conflicto", () => {
    expect(conflictoContacto(76347599, 76347599, 62104171)).toBeNull();
  });

  it("contacto distinto → mensaje de bloqueo con los tres identificadores", () => {
    const msg = conflictoContacto(111, 76347599, 62104171);
    expect(msg).toContain("#111");
    expect(msg).toContain("#62104171");
    expect(msg).toContain("#76347599");
  });
});

describe("UI paso 2 — origen del cliente y verificación del lead", () => {
  it("CASO 15/19: ?lead_id válido selecciona la modalidad Lead de Kommo", () => {
    expect(origenInicialCliente(62104171)).toBe("kommo");
    expect(origenInicialCliente(null)).toBe("local");
    expect(origenInicialCliente(0)).toBe("local");
  });

  it("CASO 16: sin verificación válida no se puede continuar en modalidad Kommo", () => {
    expect(puedeContinuarPaso2("kommo", { estado: "idle" }, true)).toBe(false);
    expect(puedeContinuarPaso2("kommo", { estado: "verificando" }, true)).toBe(false);
    expect(puedeContinuarPaso2("kommo", { estado: "invalido", mensaje: "x" }, true)).toBe(false);
  });

  it("CASO 17: respuesta válida → tarjeta con identidad y avance permitido", () => {
    const v = interpretarValidacionLead({
      success: true, valid: true, lead_id: 62104171, lead_nombre: "KEVIN RB",
      pipeline_id: 100, status_id: 9, contact_id: 76347599,
      contacto_nombre: "Kevin RB", contacto_telefono: null,
    });
    expect(v.estado).toBe("valido");
    if (v.estado === "valido") expect(v.lead.contact_id).toBe(76347599);
    expect(puedeContinuarPaso2("kommo", v, true)).toBe(true);
  });

  it("CASO 18: respuesta inválida → bloqueo con el motivo del servicio", () => {
    const v = interpretarValidacionLead({ success: true, valid: false, reason: "pipeline_mismatch", message: "otro embudo" });
    expect(v).toEqual({ estado: "invalido", mensaje: "otro embudo" });
    expect(puedeContinuarPaso2("kommo", v, true)).toBe(false);
    expect(interpretarValidacionLead(null).estado).toBe("invalido");
  });

  it("CASO 20: los datos de Kommo son solo sugerencias para la ficha local", () => {
    const v = interpretarValidacionLead({
      valid: true, lead_id: 1, contact_id: 2, lead_nombre: "LEAD", contacto_nombre: null, contacto_telefono: "999888777",
    });
    if (v.estado !== "valido") throw new Error("debería ser válido");
    expect(sugerenciasClienteDesdeLead(v.lead)).toEqual({ nombre: "LEAD", telefono: "999888777" });
  });

  it("cliente local mantiene el flujo actual (sin lead)", () => {
    expect(puedeContinuarPaso2("local", { estado: "idle" }, true)).toBe(true);
    expect(puedeContinuarPaso2("local", { estado: "idle" }, false)).toBe(false);
  });
});
