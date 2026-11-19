import { describe, it, expect } from "vitest";
import { calcularPosicionFirmas, FIRMA_ALTO_IMG_MIN } from "@/components/alquileres/ContractPDF";

describe("posición de firmas", () => {
  it("el trazo de firma nunca empieza por encima del final de los términos", () => {
    for (const fin of [200, 240, 252, 255]) {
      const { firmasY, firmaMaxH } = calcularPosicionFirmas(fin, 269);
      expect(firmasY - firmaMaxH).toBeGreaterThanOrEqual(fin);
      expect(firmaMaxH).toBeGreaterThanOrEqual(FIRMA_ALTO_IMG_MIN);
    }
  });
});
