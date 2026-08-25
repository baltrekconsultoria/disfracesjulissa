import { describe, it, expect } from "vitest";
import {
  esElegibleRecibi,
  estadoAdmiteRecibi,
  trasladoPendiente,
  contarElegiblesRecibi,
  muestraPendienteRecibi,
} from "@/lib/recibi";

describe("estadoAdmiteRecibi", () => {
  it("acepta activo y reservado", () => {
    expect(estadoAdmiteRecibi("activo")).toBe(true);
    expect(estadoAdmiteRecibi("reservado")).toBe(true);
  });
  it("rechaza estados finales", () => {
    for (const e of ["devuelto", "observado", "perdido", "vencido", "anulado", null, undefined, ""]) {
      expect(estadoAdmiteRecibi(e as any)).toBe(false);
    }
  });
});

describe("trasladoPendiente", () => {
  it("false si no requiere traslado", () => {
    expect(trasladoPendiente({ requiere_traslado: false })).toBe(false);
  });
  it("true si requiere traslado y no está recepcionado", () => {
    expect(trasladoPendiente({ requiere_traslado: true, traslados: { estado: "en_transito" } })).toBe(true);
    expect(trasladoPendiente({ requiere_traslado: true, traslados: null })).toBe(true);
    expect(trasladoPendiente({ requiere_traslado: true, traslado: { estado: "pendiente" } })).toBe(true);
  });
  it("false si el traslado está recepcionado (array o objeto)", () => {
    expect(trasladoPendiente({ requiere_traslado: true, traslados: [{ estado: "recepcionado" }] })).toBe(false);
    expect(trasladoPendiente({ requiere_traslado: true, traslado: { estado: "recepcionado" } })).toBe(false);
  });
});

describe("esElegibleRecibi", () => {
  it("activo sin firma ni traslado es elegible", () => {
    expect(esElegibleRecibi({ estado: "activo", firma_recibi: null })).toBe(true);
  });
  it("reservado sin firma es elegible", () => {
    expect(esElegibleRecibi({ estado: "reservado", firma_recibi: null })).toBe(true);
  });
  it("devuelto sin firma NO es elegible (caso contrato 000323)", () => {
    expect(esElegibleRecibi({ estado: "devuelto", firma_recibi: null })).toBe(false);
    expect(esElegibleRecibi({ estado: "devuelto", firma_recibi: null }, true)).toBe(false);
  });
  it("ya firmado NO es elegible", () => {
    expect(esElegibleRecibi({ estado: "activo", firma_recibi: "data:image/png;base64,x" })).toBe(false);
  });
  it("traslado pendiente sin override NO es elegible; con override sí", () => {
    const row = { estado: "reservado", firma_recibi: null, requiere_traslado: true, traslados: { estado: "en_transito" } };
    expect(esElegibleRecibi(row)).toBe(false);
    expect(esElegibleRecibi(row, true)).toBe(true);
  });
});

describe("contarElegiblesRecibi", () => {
  const rows = [
    { estado: "activo", firma_recibi: null },
    { estado: "devuelto", firma_recibi: null },
    { estado: "activo", firma_recibi: "x" },
    { estado: "reservado", firma_recibi: null, requiere_traslado: true, traslados: { estado: "pendiente" } },
  ];
  it("cuenta sin override", () => expect(contarElegiblesRecibi(rows)).toBe(1));
  it("cuenta con override de traslado", () => expect(contarElegiblesRecibi(rows, true)).toBe(2));
});

describe("muestraPendienteRecibi", () => {
  it("no muestra si el contrato no fue generado", () => {
    expect(muestraPendienteRecibi({ estado: "activo", firma_recibi: null, contrato_generado_at: null })).toBe(false);
  });
  it("muestra para activo con contrato y sin firma", () => {
    expect(muestraPendienteRecibi({ estado: "activo", firma_recibi: null, contrato_generado_at: "2026-01-01" })).toBe(true);
  });
  it("no muestra para devuelto sin firma", () => {
    expect(muestraPendienteRecibi({ estado: "devuelto", firma_recibi: null, contrato_generado_at: "2026-01-01" })).toBe(false);
  });
  it("muestra pendiente aunque el traslado esté pendiente (se puede forzar)", () => {
    expect(
      muestraPendienteRecibi({
        estado: "reservado",
        firma_recibi: null,
        contrato_generado_at: "2026-01-01",
        requiere_traslado: true,
        traslados: { estado: "en_transito" },
      })
    ).toBe(true);
  });
});

/**
 * Wiring continuidad ACEPTADO → RECIBÍ (Plan A): al leer el contrato recién creado,
 * la fila base pasada a EntregaRecibiDialog debe ser una elegible del contrato.
 */
describe("continuidad ACEPTADO → RECIBÍ: fila base del contrato recién creado", () => {
  const pickBase = (rows: any[]) => rows.find((r) => esElegibleRecibi(r, true)) ?? rows[0];

  it("elige la primera fila elegible en contrato multi-disfraz", () => {
    const rows = [
      { id: "a", estado: "activo", firma_recibi: "x" },
      { id: "b", estado: "activo", firma_recibi: null },
      { id: "c", estado: "activo", firma_recibi: null },
    ];
    expect(pickBase(rows).id).toBe("b");
  });

  it("considera elegible una fila con traslado pendiente (entrega forzada)", () => {
    const rows = [
      { id: "a", estado: "activo", firma_recibi: null, requiere_traslado: true, traslado: { estado: "en_transito" } },
    ];
    expect(pickBase(rows).id).toBe("a");
    expect(esElegibleRecibi(rows[0] as any, false)).toBe(false);
  });

  it("no oculta contratos sin elegibles: devuelve la primera fila y la UI avisa", () => {
    const rows = [{ id: "a", estado: "devuelto", firma_recibi: "x" }];
    expect(pickBase(rows).id).toBe("a");
    expect(esElegibleRecibi(rows[0] as any, true)).toBe(false);
  });
});
