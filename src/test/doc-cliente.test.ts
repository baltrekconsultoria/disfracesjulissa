import { describe, it, expect } from "vitest";
import { docValido } from "@/lib/cliente";
describe("docValido", () => {
  it("casos", () => {
    expect(docValido("12345678")).toBe(true);
    expect(docValido("1234567")).toBe(true);
    expect(docValido("20451717368")).toBe(true);
    expect(docValido("CE123456")).toBe(true);
    expect(docValido("ABC123456789")).toBe(true);
    expect(docValido("003566585")).toBe(true);
    expect(docValido("0012345678")).toBe(true);
    expect(docValido("000000000")).toBe(false);
    expect(docValido("00000000")).toBe(false);
    expect(docValido("00000000000")).toBe(false);
    expect(docValido("")).toBe(false);
  });
});
