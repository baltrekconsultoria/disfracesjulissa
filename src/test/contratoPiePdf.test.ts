import { describe, expect, it } from "vitest";
import jsPDF from "jspdf";
import { drawCondicionesYFirmas } from "@/components/alquileres/ContractPDF";

async function textos(yInicio: number, opts: Record<string, string | null>, acepta: boolean | null = true) {
  const doc = new jsPDF({ unit: "mm", format: "a4" });
  const out: { t: string; y: number }[] = [];
  const real = doc.text.bind(doc);
  (doc as any).text = (t: string | string[], x: number, y: number, o?: any) => {
    out.push({ t: Array.isArray(t) ? t.join(" ") : t, y });
    return real(t as any, x, y, o);
  };
  await drawCondicionesYFirmas(doc, yInicio, acepta, opts as any);
  return { out, pageH: doc.internal.pageSize.getHeight() };
}

const base = { clienteNombre: "ERICK HERRERA", clienteDni: "75879924" };

describe("pie del contrato dentro de la hoja", () => {
  for (const y of [150, 200, 215, 225, 235]) {
    for (const [nombre, extra] of [
      ["recoge el titular", {}],
      ["recoge un tercero", { recogeNombre: "ANA PEREZ", recogeDocNumero: "12345678", recogeRelacion: "MADRE" }],
    ] as const) {
      it(`${nombre}, condiciones desde y=${y}`, async () => {
        const { out, pageH } = await textos(y, { ...base, ...extra });
        for (const o of out) expect(o.y).toBeLessThanOrEqual(pageH - 4);
        expect(out.filter((o) => o.t.startsWith("DNI N°")).length).toBe(2);
        expect(out.some((o) => o.t === "¡Gracias por su preferencia!")).toBe(true);
      });
    }
  }
});
