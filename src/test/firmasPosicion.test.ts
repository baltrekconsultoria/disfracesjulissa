import { describe, it, expect } from "vitest";
import jsPDF from "jspdf";
import { calcularPosicionFirmas, drawCondicionesYFirmas, FIRMA_ALTO_IMG_MIN } from "@/components/alquileres/ContractPDF";

describe("posición de firmas", () => {
  it("el trazo de firma nunca empieza por encima del final de los términos", () => {
    for (const fin of [200, 240, 255, 262, 270]) {
      const { firmasY, firmaMaxH } = calcularPosicionFirmas(fin, 269);
      expect(firmasY - firmaMaxH).toBeGreaterThanOrEqual(fin);
      expect(firmasY - fin).toBeGreaterThanOrEqual(FIRMA_ALTO_IMG_MIN);
    }
  });

  it("la línea de firma queda debajo de la nota «Al firmar…» aunque los términos empiecen bajo (caso 000893)", async () => {
    for (const y of [215, 225, 230, 240]) {
      const doc = new jsPDF({ unit: "mm", format: "a4" });
      const lineas: number[] = [];
      let nota = 0;
      const rl = doc.line.bind(doc);
      (doc as any).line = (a: number, b: number, c: number, d: number) => { lineas.push(b); return rl(a, b, c, d); };
      const rt = doc.text.bind(doc);
      (doc as any).text = (t: any, x: number, yy: number, o?: any) => { if (String(t).includes("conformidad") || String(t).startsWith("Al firmar")) nota = yy; return rt(t, x, yy, o); };
      await drawCondicionesYFirmas(doc, y, true, { clienteNombre: "KEVIN RAMOS BONIFACIO", clienteDni: "72696484" } as any);
      expect(lineas[0] - nota).toBeGreaterThanOrEqual(FIRMA_ALTO_IMG_MIN);
    }
  });
});
