import { describe, it, expect } from "vitest";
import { CATEGORIAS } from "@/hooks/useDisfraces";
import { MOTIVO_DESARMADO } from "@/components/inventory/BajaDialog";

describe("otros disfraces (a pedido)", () => {
  it("aparece como opción de Disfraz", () => {
    expect(CATEGORIAS.find((c) => c.value === "otros")?.label).toBe("Otros disfraces (a pedido)");
  });
  it("tiene motivo de baja por desarmado", () => {
    expect(MOTIVO_DESARMADO).toMatch(/DESARMADO/);
  });
});
