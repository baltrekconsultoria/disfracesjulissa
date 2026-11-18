import { describe, it, expect } from "vitest";
import { CONTRATO_CLAUSULAS, textoSede } from "@/lib/constants";

describe("sedes del contrato", () => {
  it("cláusula 5 menciona cualquiera de nuestras sedes", () => {
    expect(CONTRATO_CLAUSULAS[4]).toContain("hasta su entrega en cualquiera de nuestras sedes.");
    expect(CONTRATO_CLAUSULAS[4]).not.toContain("tienda");
  });
  it("texto de sede Lince y Breña", () => {
    expect(textoSede("LINCE")).toBe("Sede Lince: Jr. José Gálvez 1869, Lince");
    expect(textoSede("BRENA")).toBe("Sede Breña: Av. Arica 849, Breña");
    expect(textoSede(null)).toBeNull();
  });
});
