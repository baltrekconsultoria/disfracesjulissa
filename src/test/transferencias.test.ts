import { describe, it, expect } from "vitest";
import {
  toMacroEstado,
  puedeCancelar,
  unidadComprometida,
  unidadEnTransito,
  parseObservacion,
  setSnapshotOrigen,
  setSnapshotDestino,
  resumenRecepcion,
  resolverEscaneo,
  itemConDiscrepancia,
  ESTADOS_ACTIVOS,
} from "@/lib/transferencias";

describe("mapping de estados (3 macro estados)", () => {
  it("agrupa pendiente/preparado en preparación", () => {
    expect(toMacroEstado("pendiente")).toBe("preparacion");
    expect(toMacroEstado("preparado")).toBe("preparacion");
  });
  it("agrupa en_transito/en_destino en tránsito", () => {
    expect(toMacroEstado("en_transito")).toBe("transito");
    expect(toMacroEstado("en_destino")).toBe("transito");
  });
  it("recepcionado => recibida, cancelado => cancelada", () => {
    expect(toMacroEstado("recepcionado")).toBe("recibida");
    expect(toMacroEstado("cancelado")).toBe("cancelada");
  });
});

describe("R-T08 cancelación solo antes del despacho", () => {
  it("permite cancelar en preparación", () => {
    expect(puedeCancelar("pendiente")).toBe(true);
    expect(puedeCancelar("preparado")).toBe(true);
  });
  it("bloquea cancelar tras el despacho", () => {
    expect(puedeCancelar("en_transito")).toBe(false);
    expect(puedeCancelar("en_destino")).toBe(false);
    expect(puedeCancelar("recepcionado")).toBe(false);
  });
});

describe("R-T02 / R-T06 compromiso de unidad", () => {
  it("una unidad en preparación ya está comprometida", () => {
    expect(unidadComprometida("pendiente")).toBe(true);
    expect(unidadComprometida("preparado")).toBe(true);
  });
  it("recepcionada o cancelada libera la unidad", () => {
    expect(unidadComprometida("recepcionado")).toBe(false);
    expect(unidadComprometida("cancelado")).toBe(false);
  });
  it("en tránsito es condición logística, no estado maestro", () => {
    expect(unidadEnTransito("en_transito")).toBe(true);
    expect(unidadEnTransito("preparado")).toBe(false);
  });
});

describe("R-T10 checklist origen vs destino", () => {
  const obs = "FALTA: SOMBRERO | NOTA LIBRE | RECEP: CAPA (RASGADA)";

  it("separa ambos snapshots", () => {
    const p = parseObservacion(obs);
    expect(p.origen).toEqual(["FALTA: SOMBRERO"]);
    expect(p.destino).toEqual(["RECEP: CAPA (RASGADA)"]);
    expect(p.otros).toEqual(["NOTA LIBRE"]);
  });

  it("actualizar origen NO borra el snapshot de destino", () => {
    const next = setSnapshotOrigen(obs, ["GUANTES"]);
    const p = parseObservacion(next);
    expect(p.origen).toEqual(["FALTA: GUANTES"]);
    expect(p.destino).toEqual(["RECEP: CAPA (RASGADA)"]);
    expect(p.otros).toEqual(["NOTA LIBRE"]);
  });

  it("actualizar destino NO borra el snapshot de origen", () => {
    const next = setSnapshotDestino(obs, ["RECEP: BOTAS"]);
    const p = parseObservacion(next);
    expect(p.origen).toEqual(["FALTA: SOMBRERO"]);
    expect(p.destino).toEqual(["RECEP: BOTAS"]);
  });

  it("sin contenido devuelve null", () => {
    expect(setSnapshotOrigen(null, [])).toBeNull();
  });
});

describe("R-T03 / R-T07 recepción por unidad y parcial", () => {
  const mk = (n: number, recibidos: number) =>
    Array.from({ length: n }, (_, i) => ({
      id: `i${i}`,
      ubicacion_destino_final_id: i < recibidos ? "u1" : null,
      observacion: null as string | null,
    }));

  it("20 enviados / 19 recibidos no cierra silenciosamente", () => {
    const r = resumenRecepcion(mk(20, 19));
    expect(r.recibidos).toBe(19);
    expect(r.pendientes).toBe(1);
    expect(r.completa).toBe(false);
    expect(r.parcial).toBe(true);
  });

  it("93/100 mantiene la transferencia abierta", () => {
    const r = resumenRecepcion(mk(100, 93));
    expect(r.porcentaje).toBe(93);
    expect(r.completa).toBe(false);
  });

  it("100% recibido permite cierre normal", () => {
    const r = resumenRecepcion(mk(5, 5));
    expect(r.completa).toBe(true);
    expect(r.parcial).toBe(false);
  });

  it("cuenta discrepancias", () => {
    const items = mk(3, 3);
    items[0].observacion = "RECEP: CAPA (ROTA)";
    const r = resumenRecepcion(items);
    expect(r.conDiscrepancia).toBe(1);
    expect(itemConDiscrepancia(items[0])).toBe(true);
    expect(itemConDiscrepancia(items[1])).toBe(false);
  });
});

describe("R-T09 SKU no previsto", () => {
  const items = [
    { id: "a", disfraz_id: "uuid-1", sku: "DJ-000001", ubicacion_destino_final_id: null, observacion: null },
    { id: "b", disfraz_id: "uuid-2", sku: "DJ-000002", ubicacion_destino_final_id: "u1", observacion: null },
  ];

  it("acepta por UUID", () => {
    expect(resolverEscaneo(items, "uuid-1", "")).toEqual({ tipo: "ok", itemId: "a" });
  });
  it("acepta por SKU", () => {
    expect(resolverEscaneo(items, null, "dj-000001")).toEqual({ tipo: "ok", itemId: "a" });
  });
  it("detecta ya recibido", () => {
    expect(resolverEscaneo(items, "uuid-2", "")).toEqual({ tipo: "ya_recibido", itemId: "b" });
  });
  it("rechaza SKU ajeno sin agregarlo", () => {
    expect(resolverEscaneo(items, "uuid-9", "DJ-999999")).toEqual({ tipo: "no_pertenece" });
  });
});

describe("integridad DB pendiente (contrato de estados)", () => {
  it("los estados activos del guard SQL coinciden con ESTADOS_ACTIVOS del cliente", () => {
    expect([...ESTADOS_ACTIVOS].sort()).toEqual(
      ["en_destino", "en_transito", "pendiente", "preparado"].sort()
    );
  });

  it("no permite cancelar desde estados ya despachados", () => {
    expect(puedeCancelar("en_transito")).toBe(false);
    expect(puedeCancelar("en_destino")).toBe(false);
    expect(puedeCancelar("recepcionado")).toBe(false);
    expect(puedeCancelar("pendiente")).toBe(true);
    expect(puedeCancelar("preparado")).toBe(true);
  });
});
