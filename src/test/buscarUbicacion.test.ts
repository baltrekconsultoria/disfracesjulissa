import { describe, it, expect } from "vitest";
import { buscarUbicaciones, normalizarUbicacion } from "@/lib/buscarUbicacion";
const mk = (path: string) => ({ path, normPath: normalizarUbicacion(path) });
const items = [
  "Almacén Principal (Breña) > Piso 1 > Bloque Amarillo > Sección 4 > Sector A",
  "Almacén Principal (Breña) > Piso 1 > Bloque Amarillo > Sección 14 > Sector A",
  "Almacén Principal (Breña) > Piso 4 > Bloque Azul > Sección 1",
  "Almacén Principal (Breña) > Piso 4 > Bloque Blanco > Sección 10",
].map(mk);
describe("buscarUbicaciones", () => {
  it("breña piso 4 muestra primero Piso 4", () => {
    const r = buscarUbicaciones(items, "breña piso 4").map((x) => x.path);
    expect(r[0]).toContain("Piso 4");
    expect(r[1]).toContain("Piso 4");
  });
  it("un número no coincide con números más largos", () => {
    const r = buscarUbicaciones(items, "sección 1").map((x) => x.path);
    expect(r[0]).toBe("Almacén Principal (Breña) > Piso 4 > Bloque Azul > Sección 1");
    expect(r.some((p) => p.endsWith("Sección 10"))).toBe(false);
  });
});
