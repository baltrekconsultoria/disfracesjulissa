import { describe, it, expect } from "vitest";
import {
  evaluarCancelacion,
  contarTrasladosACancelar,
  muestraAccionCancelar,
  motivoValido,
} from "@/lib/cancelacion";

describe("cancelación de contratos", () => {
  it("permite cancelar reservado sin RECIBÍ", () => {
    expect(evaluarCancelacion([{ estado: "reservado", firma_recibi: null }]).puede).toBe(true);
  });

  it("permite cancelar activo sin RECIBÍ", () => {
    expect(evaluarCancelacion([{ estado: "activo" }]).puede).toBe(true);
  });

  it("bloquea si alguna fila tiene RECIBÍ", () => {
    const r = evaluarCancelacion([{ estado: "activo" }, { estado: "activo", firma_recibi: "data:img" }]);
    expect(r.puede).toBe(false);
    expect(r.motivo).toBe("recibi_firmado");
  });

  it("bloquea contratos ya cerrados", () => {
    const r = evaluarCancelacion([{ estado: "devuelto" }]);
    expect(r.motivo).toBe("estado_no_vigente");
  });

  it("bloquea si el traslado ya tuvo movimiento físico", () => {
    for (const estado of ["en_transito", "en_destino", "recepcionado"]) {
      const r = evaluarCancelacion([{ estado: "reservado", traslado: { estado } }]);
      expect(r.puede).toBe(false);
      expect(r.motivo).toBe("traslado_en_curso");
    }
  });

  it("permite cancelar con traslado pendiente/preparado y los cuenta", () => {
    const rows = [
      { estado: "reservado", traslado: { estado: "pendiente" } },
      { estado: "reservado", traslados: [{ estado: "preparado" }] },
      { estado: "activo" },
    ];
    expect(evaluarCancelacion(rows).puede).toBe(true);
    expect(contarTrasladosACancelar(rows)).toBe(2);
  });

  it("multi-disfraz: un estado cerrado bloquea todo el contrato", () => {
    expect(evaluarCancelacion([{ estado: "activo" }, { estado: "anulado" }]).puede).toBe(false);
  });

  it("no ofrece la acción en contratos anulados o con RECIBÍ", () => {
    expect(muestraAccionCancelar({ estado: "anulado" })).toBe(false);
    expect(muestraAccionCancelar({ estado: "activo", firma_recibi: "x" })).toBe(false);
    expect(muestraAccionCancelar({ estado: "activo" })).toBe(true);
  });

  it("exige motivo mínimo", () => {
    expect(motivoValido("   ")).toBe(false);
    expect(motivoValido("EVENTO CANCELADO")).toBe(true);
  });
});
