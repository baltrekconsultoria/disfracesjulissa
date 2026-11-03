import { describe, expect, it } from "vitest";
import { clasificarInspeccion, contratoElegibleParaOutbox, debeProcesarPorCutoff } from "@/lib/devolucionAutomatizacion";

describe("automatización de devolución", () => {
  it("PASS: varios disfraces sólo son elegibles cuando todos fueron recibidos sin incidencias", () => {
    expect(contratoElegibleParaOutbox([{ recibido: true, tieneIncidencias: false }, { recibido: true, tieneIncidencias: false }])).toBe(true);
  });
  it("FAIL: devolución parcial o con incidencia no genera evento", () => {
    expect(contratoElegibleParaOutbox([{ recibido: true, tieneIncidencias: false }, { recibido: false, tieneIncidencias: false }])).toBe(false);
    expect(contratoElegibleParaOutbox([{ recibido: true, tieneIncidencias: true }])).toBe(false);
  });
  it("usa la recepción final, no la creación, frente al cutoff", () => {
    expect(debeProcesarPorCutoff("2026-11-05T15:00:00Z", "2026-11-01T00:00:00Z")).toBe(true);
    expect(debeProcesarPorCutoff("2026-10-31T23:59:59Z", "2026-11-01T00:00:00Z")).toBe(false);
  });
  it("comentario operativo no es incidencia; observación explícita y daño sí", () => {
    expect(clasificarInspeccion(false, false)).toEqual({ tieneIncidencias: false, estadoAlquiler: "devuelto" });
    expect(clasificarInspeccion(false, true).estadoAlquiler).toBe("observado");
    expect(clasificarInspeccion(true, false).tieneIncidencias).toBe(true);
  });
});
