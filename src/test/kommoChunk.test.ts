import { describe, expect, it } from "vitest";
import {
  DRIVE_HARD_LIMIT,
  binaryPartSize,
  DRIVE_SAFE_PART,
  MULTIPART_OVERHEAD_MARGIN,
  partLimitFromMessage,
  safePartSize,
} from "../../supabase/functions/_shared/chunk";

describe("safePartSize", () => {
  it("usa 480 KiB cuando la sesión no informa límite", () => {
    expect(safePartSize(null, null)).toBe(DRIVE_SAFE_PART);
    expect(DRIVE_SAFE_PART).toBe(491520);
  });

  it("nunca alcanza el límite duro de Kommo", () => {
    for (const sesion of [null, 0, -1, 524288, 1048576, NaN]) {
      const size = safePartSize(sesion as number, DRIVE_HARD_LIMIT);
      expect(size).toBeLessThanOrEqual(DRIVE_HARD_LIMIT - MULTIPART_OVERHEAD_MARGIN);
      expect(size).toBeGreaterThan(0);
    }
  });

  it("respeta con margen un límite de sesión más pequeño", () => {
    expect(safePartSize(262144, null)).toBe(262144 - MULTIPART_OVERHEAD_MARGIN);
  });

  it("aplica margen también al límite leído del error 409", () => {
    const size = safePartSize(null, 524288);
    expect(size).toBe(491520);
    expect(size).toBeLessThan(524288);
  });

  it("nunca devuelve un tamaño no positivo con límites diminutos", () => {
    const size = safePartSize(1024, null);
    expect(size).toBeGreaterThan(0);
    expect(size).toBeLessThanOrEqual(1024);
  });
});

describe("partLimitFromMessage", () => {
  it("extrae el límite del mensaje 409 de Kommo", () => {
    expect(
      partLimitFromMessage("Kommo 409 en Files API: ResourceConflict: part too big, part limit is: 524288"),
    ).toBe(524288);
  });

  it("devuelve null si el mensaje no contiene el límite", () => {
    expect(partLimitFromMessage("Kommo 500 error temporal")).toBeNull();
  });
});

describe("binaryPartSize", () => {
  it("respeta exactamente el max_part_size de la sesión (512 KiB)", () => {
    expect(binaryPartSize(524288, null)).toBe(524288);
  });

  it("respeta un max_part_size menor (128 KiB)", () => {
    expect(binaryPartSize(131072, null)).toBe(131072);
  });

  it("acota al límite duro cuando la sesión informa un valor mayor", () => {
    expect(binaryPartSize(DRIVE_HARD_LIMIT * 4, null)).toBe(DRIVE_HARD_LIMIT);
  });

  it("usa el límite deseado cuando la sesión no informa nada", () => {
    expect(binaryPartSize(null, 200000)).toBe(200000);
  });

  it("cae al límite duro sin sesión ni deseado", () => {
    expect(binaryPartSize(null, null)).toBe(DRIVE_HARD_LIMIT);
  });

  it("ignora valores inválidos (0, negativos, NaN)", () => {
    for (const invalido of [0, -1, -524288, NaN]) {
      const size = binaryPartSize(invalido, null);
      expect(size).toBe(DRIVE_HARD_LIMIT);
      expect(size).toBeGreaterThan(0);
    }
    expect(binaryPartSize(0, 4096)).toBe(4096);
    expect(binaryPartSize(NaN, NaN)).toBe(DRIVE_HARD_LIMIT);
  });

  it("no aplica margen multipart (a diferencia de safePartSize)", () => {
    expect(binaryPartSize(524288, null)).toBeGreaterThan(safePartSize(524288, null));
  });
});
