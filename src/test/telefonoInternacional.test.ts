import { describe, expect, it } from "vitest";
import {
  normalizarTelefonoE164,
  telefonoValidoE164,
  mensajeErrorTelefono,
  detectarPais,
  numeroNacional,
  variantesTelefonoBusqueda,
  listaPaises,
  PAIS_DEFECTO,
} from "../lib/telefono";
import { telefonoValido, motivosFichaIncompleta } from "../lib/cliente";
import { phoneSearchVariants } from "../../supabase/functions/_shared/contact-resolver";
import { phoneVariants } from "../../supabase/functions/_shared/prereserva";

const { normalizePhone } = await import("../../supabase/functions/_shared/kommo.ts");

describe("Fase 2F-4Z — celular peruano (frontend)", () => {
  it("acepta 9 dígitos empezando en 9 y normaliza a E.164", () => {
    expect(normalizarTelefonoE164("987654321")).toBe("+51987654321");
    expect(normalizarTelefonoE164("987 654 321")).toBe("+51987654321");
  });
  it("acepta prefijos 51, +51 y 051 con el mismo resultado histórico", () => {
    expect(normalizarTelefonoE164("51987654321")).toBe("+51987654321");
    expect(normalizarTelefonoE164("+51987654321")).toBe("+51987654321");
    expect(normalizarTelefonoE164("+51 987 654 321")).toBe("+51987654321");
    expect(normalizarTelefonoE164("051987654321")).toBe("+51987654321");
  });
  it("rechaza celular peruano de 8 dígitos (caso 000697)", () => {
    expect(normalizarTelefonoE164("99742749")).toBeNull();
    expect(telefonoValidoE164("99742749")).toBe(false);
    expect(mensajeErrorTelefono("99742749")).toContain("deben ser 9");
  });
  it("rechaza peruano que no empieza en 9 y fijos de Lima", () => {
    expect(normalizarTelefonoE164("187654321")).toBeNull();
    expect(normalizarTelefonoE164("014567890")).toBeNull();
    expect(normalizarTelefonoE164("+5114567890")).toBeNull();
  });
});

describe("Fase 2F-4Z — números extranjeros (frontend)", () => {
  it("acepta E.164 explícito de EE. UU., España, Chile y Colombia", () => {
    expect(normalizarTelefonoE164("+14155552671")).toBe("+14155552671");
    expect(normalizarTelefonoE164("+34612345678")).toBe("+34612345678");
    expect(normalizarTelefonoE164("+56912345678")).toBe("+56912345678");
    expect(normalizarTelefonoE164("+573001234567")).toBe("+573001234567");
  });
  it("acepta número nacional con el país correcto seleccionado", () => {
    expect(normalizarTelefonoE164("4155552671", "US")).toBe("+14155552671");
    expect(normalizarTelefonoE164("612345678", "ES")).toBe("+34612345678");
  });
  it("rechaza número extranjero con país seleccionado incorrecto", () => {
    expect(normalizarTelefonoE164("4155552671", "PE")).toBeNull();
    expect(mensajeErrorTelefono("4155552671", "PE")).toBeTruthy();
  });
  it("rechaza número extranjero inválido para su país", () => {
    expect(normalizarTelefonoE164("+34912345")).toBeNull();
    expect(mensajeErrorTelefono("+34912345")).toContain("país");
  });
  it("detecta el país y expone el número nacional para edición", () => {
    expect(detectarPais("+14155552671")).toBe("US");
    expect(detectarPais("987654321")).toBe("PE");
    expect(numeroNacional("+14155552671")).toBe("4155552671");
    expect(listaPaises()[0].codigo).toBe(PAIS_DEFECTO);
  });
});

describe("Fase 2F-4Z — backend normalizePhone: compatibilidad histórica exacta", () => {
  it("mantiene idéntica salida para todos los formatos peruanos vigentes", () => {
    expect(normalizePhone("987654321")).toBe("+51987654321");
    expect(normalizePhone("51987654321")).toBe("+51987654321");
    expect(normalizePhone("+51987654321")).toBe("+51987654321");
    expect(normalizePhone("051987654321")).toBe("+51987654321");
    expect(normalizePhone("+51 987 654 321")).toBe("+51987654321");
  });
  it("sigue rechazando lo que antes rechazaba", () => {
    expect(normalizePhone("99742749")).toBeNull(); // 8 dígitos (000697)
    expect(normalizePhone("014567890")).toBeNull(); // fijo Lima sin +
    expect(normalizePhone("123")).toBeNull();
    expect(normalizePhone("")).toBeNull();
    expect(normalizePhone(null)).toBeNull();
    expect(normalizePhone("14155552671")).toBeNull(); // extranjero sin prefijo +
  });
  it("acepta E.164 internacional explícito (lo que el frontend ya validó)", () => {
    expect(normalizePhone("+14155552671")).toBe("+14155552671");
    expect(normalizePhone("+34612345678")).toBe("+34612345678");
    expect(normalizePhone("+56912345678")).toBe("+56912345678");
  });
});

describe("Fase 2F-4Z — búsqueda y deduplicación en Kommo", () => {
  it("phoneSearchVariants: Perú incluye local y 51; extranjero no recorta prefijos ajenos", () => {
    expect(phoneSearchVariants("+51987654321")).toEqual(["+51987654321", "51987654321", "987654321"]);
    expect(phoneSearchVariants("+14155552671")).toEqual(["+14155552671", "14155552671"]);
    expect(phoneSearchVariants(null)).toEqual([]);
  });
  it("phoneVariants de prereservas: histórico intacto y E.164 extranjero con y sin +", () => {
    expect(phoneVariants("987654321")).toEqual(["987654321", "51987654321", "+51987654321"]);
    expect(phoneVariants("01-4567890")).toEqual(["014567890"]); // comportamiento previo intacto
    expect(phoneVariants("+14155552671")).toEqual(["14155552671", "+14155552671"]);
  });
  it("variantesTelefonoBusqueda cubre el histórico mezclado de la base local", () => {
    expect(variantesTelefonoBusqueda("987654321")).toEqual(["987654321", "51987654321", "+51987654321"]);
    expect(variantesTelefonoBusqueda("+51987654321")).toEqual(["987654321", "51987654321", "+51987654321"]);
    expect(variantesTelefonoBusqueda("+14155552671")).toEqual(["+14155552671", "14155552671"]);
  });
});

describe("Fase 2F-4Z — validación previa a la firma", () => {
  it("telefonoValido exige celular peruano o E.164 válido", () => {
    expect(telefonoValido("987654321")).toBe(true);
    expect(telefonoValido("+14155552671")).toBe(true);
    expect(telefonoValido("99742749")).toBe(false);
    expect(telefonoValido("4567890")).toBe(false); // fijo histórico: aviso temprano
  });
  it("motivosFichaIncompleta bloquea la firma con teléfono inválido", () => {
    expect(motivosFichaIncompleta({ nombre: "ANA", dni: "70443134", telefono: "99742749" })).toContain(
      "teléfono válido (celular)",
    );
    expect(motivosFichaIncompleta({ nombre: "ANA", dni: "70443134", telefono: "+51997427491" })).toEqual([]);
  });
});
