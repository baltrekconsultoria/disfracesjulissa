import { describe, it, expect } from "vitest";
import { traerTodo, construirTabla } from "@/lib/exportar";
describe("descarga", () => {
  it("recorre todas las páginas, no solo la visible", async () => {
    const total = 2500;
    const { filas, truncado } = await traerTodo(async (p, ps) => ({ data: Array.from({ length: Math.max(0, Math.min(ps, total - p * ps)) }, (_, i) => p * ps + i) }));
    expect(filas.length).toBe(2500); expect(truncado).toBe(false);
  });
  it("corta en 10.000 filas", async () => {
    const { filas, truncado } = await traerTodo(async (_p, ps) => ({ data: Array(ps).fill(1) }));
    expect(filas.length).toBe(10000); expect(truncado).toBe(true);
  });
  it("arma filas con las columnas", () => {
    expect(construirTabla([{ a: "X", b: 2 }], [{ header: "A", valor: (r) => r.a }, { header: "B", valor: (r) => r.b }])).toEqual([["X", 2]]);
  });
});
