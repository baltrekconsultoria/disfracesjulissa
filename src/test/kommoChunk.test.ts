import { describe, expect, it } from "vitest";
import {
  DRIVE_HARD_LIMIT,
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
