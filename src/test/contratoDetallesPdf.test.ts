import { describe, expect, it } from "vitest";
import { detallePdfLimpio } from "@/components/alquileres/ContractPDF";

describe("detalles del disfraz en el PDF", () => {
  it("conserva el texto corto que debe aparecer en ACEPTADO y RECIBÍ", () => {
    expect(detallePdfLimpio("PRUEBA DE TEXTO")).toBe("PRUEBA DE TEXTO");
  });

  it("un campo vacío no produce contenido adicional", () => {
    expect(detallePdfLimpio("   ")).toBe("");
    expect(detallePdfLimpio(null)).toBe("");
  });

  it("conserva mayúsculas, acentos, números y saltos de línea", () => {
    expect(detallePdfLimpio("  CAPA MÁGICA N° 2\r\nCUELLO AZUL  ")).toBe(
      "CAPA MÁGICA N° 2\nCUELLO AZUL",
    );
  });

  it("no altera un detalle largo", () => {
    const detalle = "CAPA CON BROCHE DORADO, SOMBRERO NEGRO Y VARITA PERSONALIZADA ".repeat(8).trim();
    expect(detallePdfLimpio(detalle)).toBe(detalle);
  });
});