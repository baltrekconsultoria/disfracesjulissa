import { describe, it, expect } from "vitest";
import { variantesTelefonoBusqueda } from "@/lib/telefono";
import { normalizarDoc } from "@/lib/cliente";

describe("búsqueda comercial por teléfono y documento", () => {
  it.each(["987987654", "987 987 654", "+51 987 987 654", "51987987654", "0051987987654".slice(1)])("encuentra el celular guardado desde %s", (v) => {
    expect(variantesTelefonoBusqueda(v)).toContain("987987654");
  });
  it("normaliza documento con espacios y minúsculas", () => {
    expect(normalizarDoc(" 4567 8901 ")).toBe("45678901");
    expect(normalizarDoc("ce 001234567")).toBe("CE001234567");
  });
});
