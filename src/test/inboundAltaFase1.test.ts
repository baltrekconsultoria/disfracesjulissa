import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import {
  altaAutomaticaActiva,
  decidirAltaCliente,
  documentoValido,
  emparejarCliente,
} from "../../supabase/functions/_shared/inbound";

const MIG = readFileSync("drizzle/migrations/0001_f1_inbound_alta_segura.sql", "utf8");
const FN = readFileSync("supabase/functions/kommo-process-inbound/index.ts", "utf8");
const convert = MIG.slice(MIG.indexOf("CREATE OR REPLACE FUNCTION public.convert_kommo_prereserva"));
const alta = MIG.slice(0, MIG.indexOf("CREATE OR REPLACE FUNCTION public.convert_kommo_prereserva"));

describe("Fase 1 · alta automática inbound", () => {
  it("1. contacto nuevo con DNI + teléfono → se crea un cliente con ambos", () => {
    const d = decidirAltaCliente({ kommo_contact_id: 77, nombreContacto: "ana pérez", dni: "12345678", telefono: "987654321" });
    expect(d.crear).toBe(true);
    if (d.crear) {
      expect(d.campos).toEqual({ kommo_contact_id: 77, nombre: "ANA PÉREZ", dni: "12345678", telefono: "+51987654321", direccion: null });
      expect(d.descartados).toEqual([]);
    }
  });

  it("2. contacto nuevo sin DNI → se crea sin documento (la conversión seguirá exigiéndolo)", () => {
    const d = decidirAltaCliente({ kommo_contact_id: 77, nombreContacto: "Ana", telefono: "987654321" });
    expect(d.crear && d.campos.dni).toBe(null);
    expect(convert).toContain("COALESCE(TRIM(v_pre.dni), '') = ''");
  });

  it("documento o teléfono inválidos no se guardan nunca", () => {
    const d = decidirAltaCliente({ kommo_contact_id: 77, nombreContacto: "Ana", dni: "00000000", telefono: "12" });
    expect(d.crear && d.campos.dni).toBe(null);
    expect(d.crear && d.campos.telefono).toBe(null);
    expect(d.crear && d.descartados).toEqual(["dni", "telefono"]);
    expect(documentoValido("001234567")).toBe(true);
  });

  it("sin contacto o sin nombre de contacto → no se crea", () => {
    expect(decidirAltaCliente({ kommo_contact_id: null, nombreContacto: "Ana" }).crear).toBe(false);
    expect(decidirAltaCliente({ kommo_contact_id: 5, nombreContacto: "  " }).crear).toBe(false);
  });

  it("el alta usa el nombre del CONTACTO, no el del Lead", () => {
    expect(FN).toContain("nombreContacto: contacto?.name ?? null");
  });

  it("interruptor apagado por defecto", () => {
    expect(altaAutomaticaActiva(undefined)).toBe(false);
    expect(altaAutomaticaActiva("")).toBe(false);
    expect(altaAutomaticaActiva("false")).toBe(false);
    expect(altaAutomaticaActiva("true")).toBe(true);
    expect(FN).toContain("controlPermiteAlta(fresco.control, ev.kommo_lead_id, ev.id, lead?.id)");
    expect(FN).not.toContain("KOMMO_INBOUND_ALTA_AUTOMATICA"); // el alta ya no depende de secretos
  });

  it("el alta no escribe kommo_lead_id ni asume consentimiento", () => {
    const insert = alta.slice(alta.indexOf("INSERT INTO public.clientes"));
    expect(insert.split(";")[0]).not.toContain("kommo_lead_id");
    expect(alta).toContain("p_contact_id, false)");
  });

  it("al vincular existente solo completa kommo_contact_id vacío", () => {
    expect(FN).toMatch(/update\(\{ kommo_contact_id: contactId \}\)[\s\S]*?\.is\('kommo_contact_id', null\)/);
  });
});

describe("Fase 1 · matching", () => {
  it("3. por contacto → reutiliza", () => {
    expect(emparejarCliente({ porContacto: ["a"], porDocumento: [], porTelefono: [] })).toEqual({ ok: true, clienteId: "a", origen: "CONTACTO" });
  });
  it("4. por documento → reutiliza", () => {
    expect(emparejarCliente({ porContacto: [], porDocumento: ["b"], porTelefono: [] })).toEqual({ ok: true, clienteId: "b", origen: "DNI" });
  });
  it("5. por teléfono → reutiliza", () => {
    expect(emparejarCliente({ porContacto: [], porDocumento: [], porTelefono: ["c"] })).toEqual({ ok: true, clienteId: "c", origen: "TELEFONO" });
  });
  it("6. documento y teléfono distintos → conflicto", () => {
    expect(emparejarCliente({ porContacto: [], porDocumento: ["a"], porTelefono: ["b"] })).toMatchObject({ ok: false, motivo: "conflicto" });
  });
  it("7. dos por teléfono → ambiguo", () => {
    expect(emparejarCliente({ porContacto: [], porDocumento: [], porTelefono: ["a", "b"] })).toMatchObject({ ok: false, motivo: "ambiguo" });
  });
  it("8. dos por documento → ambiguo", () => {
    expect(emparejarCliente({ porContacto: [], porDocumento: ["a", "b"], porTelefono: [] })).toMatchObject({ ok: false, motivo: "ambiguo" });
  });
  it("10. reprocesar con cliente ya asignado no vuelve a buscar ni crear", () => {
    expect(FN).toContain("if (!previa?.cliente_id) {");
  });
});

describe("Fase 1 · base de datos", () => {
  it("11. alta con lock por contacto y relectura antes de insertar", () => {
    const lock = alta.indexOf("pg_advisory_xact_lock(hashtextextended('cliente_contacto:'");
    const relee = alta.indexOf("c.kommo_contact_id = p_contact_id");
    const ins = alta.indexOf("INSERT INTO public.clientes");
    expect(lock).toBeGreaterThan(0);
    expect(relee).toBeGreaterThan(lock);
    expect(ins).toBeGreaterThan(relee);
  });
  it("12–13. la conversión usa exactamente el cliente asignado o falla si no existe/inactivo", () => {
    expect(convert).toContain("WHERE c.id = v_pre.cliente_id AND c.activo = true");
    expect(convert).toContain("El cliente asignado a la prereserva no existe o está inactivo");
  });
  it("la conversión nunca elige con LIMIT 1", () => {
    expect(convert).not.toMatch(/ORDER BY c\.created_at LIMIT 1/);
    expect(convert).toContain("Varios clientes coinciden por");
    expect(convert).toContain("Conflicto de identidad");
  });
  it("14. la conversión conserva el kommo_lead_id de la prereserva", () => {
    expect(convert.match(/p_user_id, v_pre\.kommo_lead_id,/g)?.length).toBe(2);
  });
  it("RPC de alta solo ejecutable por el servidor", () => {
    expect(alta).toContain("FROM authenticated;");
    expect(alta).toContain("TO service_role;");
  });
});
