import { describe, it, expect } from "vitest";
import { ubicacionesHoja } from "@/hooks/useUbicaciones";
const u = (id: string, parent_id: string | null, tipo: string, activo = true) => ({ id, parent_id, tipo, activo });
describe("ubicacionesHoja", () => {
  it("incluye secciones sin sectores (Piso 4) y sectores, excluye nodos con hijos", () => {
    const r = ubicacionesHoja([u("a", null, "almacen"), u("p4", "a", "piso"), u("b", "p4", "bloque"), u("s1", "b", "seccion"),
      u("p1", "a", "piso"), u("b1", "p1", "bloque"), u("s2", "b1", "seccion"), u("x", "s2", "sector")]);
    expect(r.map((x) => x.id).sort()).toEqual(["s1", "x"]);
  });
  it("un padre con solo hijos inactivos es asignable", () => {
    expect(ubicacionesHoja([u("a", null, "almacen"), u("p", "a", "piso"), u("z", "p", "sector", false)]).map((x) => x.id)).toEqual(["p"]);
  });
});
