import { describe, it, expect } from "vitest";
import { validarFilas, COLUMNAS_IMPORT, MAX_FILAS_IMPORT } from "@/lib/importarInventario";

const ctx = {
  categorias: [{ value: "vestuario", label: "Vestuario" }, { value: "muñeco", label: "Muñeco" }],
  tallas: [{ valor: "M", parent: "adulto" }, { valor: "8", parent: "niño" }],
  temporadas: ["HALLOWEEN"],
  ubicaciones: [{ id: "u1", path: "Almacén Lince > Piso 1 > Sector D" }],
};
const head = [...COLUMNAS_IMPORT];
const fila = (o: Partial<Record<string, unknown>>) => head.map((h) => o[h] ?? "");

describe("importación de inventario", () => {
  it("acepta fila válida, pasa a mayúsculas y resuelve ubicación sin acentos", () => {
    const r = validarFilas([head, fila({ Nombre: "zorro sexy", "Categoría": "vestuario", Talla: "m", Temporada: "halloween", "Ubicación": "almacen lince>piso 1 > sector d", "Precio (S/)": 70 })], ctx);
    expect(r.filas[0].errores).toEqual([]);
    expect(r.filas[0].nombre).toBe("ZORRO SEXY");
    expect(r.filas[0].ubicacion_id).toBe("u1");
    expect(r.filas[0].precio).toBe(70);
  });
  it("rechaza filas que traen SKU (solo crea, nunca edita)", () => {
    const r = validarFilas([head, fila({ SKU: "DJ-001063", Nombre: "X", "Categoría": "Vestuario", Talla: "M" })], ctx);
    expect(r.filas[0].nivel).toBe("error");
  });
  it("rechaza ubicación inexistente y talla inválida", () => {
    const r = validarFilas([head, fila({ Nombre: "X", "Categoría": "Vestuario", Talla: "XXL", "Ubicación": "Piso 9" })], ctx);
    expect(r.filas[0].errores.length).toBe(2);
  });
  it("deriva género niño de tallas infantiles", () => {
    const r = validarFilas([head, fila({ Nombre: "X", "Categoría": "Muñeco", Talla: "8" })], ctx);
    expect(r.filas[0].genero).toBe("niño");
  });
  it("bloquea archivos con más de 1000 disfraces", () => {
    const rows = [head, ...Array.from({ length: MAX_FILAS_IMPORT + 1 }, () => fila({ Nombre: "X", "Categoría": "Vestuario", Talla: "M" }))];
    expect(validarFilas(rows, ctx).errorArchivo).toMatch(/1000/);
  });
  it("exige columnas obligatorias", () => {
    expect(validarFilas([["SKU", "Nombre"]], ctx).errorArchivo).toMatch(/Categoría/);
  });
});
