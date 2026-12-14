import { describe, it, expect } from "vitest";
import { clasificarEnvio, estadoReal, motivoResumido, resumir, type EnvioIncidencia } from "@/lib/kommoClasificacion";
import { cargarIncidencias, cargarTotales } from "@/hooks/useKommoEnvios";

const AHORA = new Date("2026-10-26T15:00:00Z");
const e = (p: Partial<EnvioIncidencia>): EnvioIncidencia => ({
  id: Math.random().toString(), numero_contrato: "000001", tipo: "ACEPTADO", estado: "error", intentos: 1,
  reintentable: true, ultimo_intento_at: "2026-10-24T00:00:00Z", mensaje_usuario: null, ultimo_error: null,
  alquiler_estado: "activo", ...p,
});

describe("clasificación Kommo", () => {
  it("reintentable con intentos < 5 va a la cola", () => {
    expect(clasificarEnvio(e({ intentos: 2 }), AHORA)).toBe("cola");
  });
  it("agotado de agosto en contrato devuelto va al historial", () => {
    expect(clasificarEnvio(e({ intentos: 5, ultimo_intento_at: "2026-08-22T00:00:00Z", alquiler_estado: "devuelto" }), AHORA)).toBe("historial");
  });
  it("000566 reservado agotado y bloqueado requiere revisión (sin corte rígido)", () => {
    expect(clasificarEnvio(e({ numero_contrato: "000566", intentos: 5, reintentable: false, alquiler_estado: "reservado" }), AHORA)).toBe("revision");
  });
  it("000628 RECIBÍ fallido reciente con ACEPTADO enviado requiere revisión", () => {
    const envios = [
      e({ numero_contrato: "000628", estado: "enviado_kommo", alquiler_estado: "devuelto" }),
      e({ numero_contrato: "000628", tipo: "RECIBI", intentos: 5, reintentable: false, alquiler_estado: "devuelto" }),
    ];
    const r = resumir(envios, AHORA);
    expect(r.registros.revision).toBe(1);
    expect(r.porTipo.revision.RECIBI).toBe(1);
    expect(r.contratosRevision.has("000628")).toBe(true);
  });
  it("contrato anulado (000649) va al historial y se etiqueta Anulado", () => {
    const x = e({ numero_contrato: "000649", intentos: 5, reintentable: false, alquiler_estado: "anulado" });
    expect(clasificarEnvio(x, AHORA)).toBe("historial");
    expect(estadoReal(x)).toBe("Anulado");
  });
  it("contrato con ambos eventos enviados (000720) no genera alerta", () => {
    const r = resumir([e({ estado: "enviado_kommo" }), e({ tipo: "RECIBI", estado: "enviado_kommo" })], AHORA);
    expect(r.registros).toEqual({ cola: 0, revision: 0, historial: 0 });
  });
  it("agotado nunca se presenta como pendiente de enviar", () => {
    expect(estadoReal(e({ intentos: 5 }))).toBe("Reintentos agotados");
    expect(estadoReal(e({ reintentable: false }))).toBe("Bloqueado");
  });
  it("cola automática vacía cuando todo está bloqueado o agotado", () => {
    expect(resumir([e({ intentos: 5 }), e({ reintentable: false })], AHORA).registros.cola).toBe(0);
  });
  it("motivo de celular inválido", () => {
    expect(motivoResumido(e({ mensaje_usuario: "El cliente no tiene un celular peruano válido" }))).toBe("Celular del cliente no válido");
  });
});

// Cliente simulado mínimo para la Data API.
function fakeClient(rows: any[], alq: any[] = [], fail = false) {
  return {
    from(tabla: string) {
      let data = tabla === "kommo_envios" ? rows : alq;
      let head = false;
      const q: any = {
        select: (_c: string, o?: any) => { head = !!o?.head; return q; },
        neq: (c: string, v: any) => { data = data.filter((r) => r[c] !== v); return q; },
        eq: (c: string, v: any) => { data = data.filter((r) => r[c] === v); return q; },
        in: (c: string, v: any[]) => { data = data.filter((r) => v.includes(r[c])); return q; },
        order: () => q,
        range: (a: number, b: number) => Promise.resolve(fail ? { data: null, error: new Error("permiso") } : { data: data.slice(a, b + 1), error: null }),
        then: (res: any, rej: any) => Promise.resolve(fail ? { error: new Error("permiso"), count: null } : head ? { count: data.length, error: null } : { data, error: null }).then(res, rej),
      };
      return q;
    },
  } as any;
}

describe("lectura sin límite fijo", () => {
  it("lee más de 50 (y más de una página de 500) incidencias", async () => {
    const rows = Array.from({ length: 620 }, (_, i) => ({ id: String(i), numero_contrato: String(i).padStart(6, "0"), estado: "error", alquiler_id: null }));
    expect((await cargarIncidencias(fakeClient(rows))).length).toBe(620);
  });
  it("totales: registros, contratos únicos y enviados", async () => {
    const rows = [
      { id: "1", numero_contrato: "A", estado: "enviado_kommo" },
      { id: "2", numero_contrato: "A", estado: "error" },
      { id: "3", numero_contrato: "B", estado: "enviado_kommo" },
    ];
    expect(await cargarTotales(fakeClient(rows))).toEqual({ registros: 3, contratos: 2, enviados: 2, noEnviados: 1 });
  });
  it("error de permisos se propaga (no se inventan conteos)", async () => {
    await expect(cargarIncidencias(fakeClient([], [], true))).rejects.toThrow("permiso");
    await expect(cargarTotales(fakeClient([], [], true))).rejects.toThrow("permiso");
  });
});

describe("cierre administrativo de revisión (000908)", () => {
  const conflicto = e({ numero_contrato: "000908", reintentable: false, intentos: 0,
    mensaje_usuario: "Kommo no respondió correctamente. Se reintentará automáticamente.",
    ultimo_error: "Conflicto de casillas en el lead 66146041 para RESERVA: el lead ya está marcado como ENTREGA." });
  it("sin cierre sigue requiriendo revisión y el motivo nombra el conflicto", () => {
    expect(clasificarEnvio(conflicto, AHORA)).toBe("revision");
    expect(motivoResumido(conflicto)).toBe("Conflicto de casillas en el Lead");
  });
  it("con cierre pasa al historial sin figurar como enviado", () => {
    const c = { ...conflicto, revision_cerrada: { motivo: "QA V4", at: "2026-12-14T22:10:00Z" } };
    expect(clasificarEnvio(c, AHORA)).toBe("historial");
    expect(estadoReal(c)).toBe("Revisión cerrada");
    expect(resumir([c], AHORA).contratosRevision.has("000908")).toBe(false);
  });
});
