// @vitest-environment node
import { describe, expect, it } from "vitest";
import readXlsxFile from "read-excel-file/node";
import { generarExcel, generarPdf } from "@/lib/exportar";

describe("regresión de exportaciones con datos sintéticos", () => {
  it("genera un Excel que conserva cabeceras, texto y montos al volver a leerlo", async () => {
    const blob = await generarExcel(["Cliente", "Monto"], [["CLIENTE QA", 19.75], ["OTRO QA", 0]]);
    const rows = await readXlsxFile(Buffer.from(await blob.arrayBuffer()));
    expect(rows).toEqual([["Cliente", "Monto"], ["CLIENTE QA", 19.75], ["OTRO QA", 0]]);
  });

  it("genera un PDF con título y contenido de la tabla", async () => {
    const pdf = generarPdf({ titulo: "reporte qa", headers: ["CLIENTE", "MONTO"], body: [["CLIENTE QA", 19.75]] });
    const bytes = Buffer.from(await pdf.arrayBuffer());
    expect(bytes.subarray(0, 5).toString()).toBe("%PDF-");
    const text = bytes.toString("latin1");
    expect(text).toContain("REPORTE QA");
    expect(text).toContain("CLIENTE QA");
    expect(text).toContain("19.75");
  });
});
