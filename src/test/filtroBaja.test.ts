import { describe, it, expect } from "vitest";
import { resolverFiltroBaja } from "@/hooks/useDisfraces";
describe("filtro De Baja", () => {
  it("elegir De Baja lista inactivos aunque 'Solo activos' esté encendido", () => {
    expect(resolverFiltroBaja({ estadoAlquiler: "de_baja", soloActivos: true })).toBe("solo_bajas");
  });
  it("sin filtro de baja respeta 'Solo activos'", () => {
    expect(resolverFiltroBaja({ estadoAlquiler: "", soloActivos: true })).toBe("solo_activos");
    expect(resolverFiltroBaja({ estadoAlquiler: "", soloActivos: false })).toBe("todos");
  });
});
