import writeExcelFile from "write-excel-file/browser";
import { jsPDF } from "jspdf";
import autoTable from "jspdf-autotable";

export type Celda = string | number | null;
export interface ColumnaExport<T> { header: string; valor: (row: T) => Celda }

export const MAX_FILAS_EXPORT = 10000;
const LOTE = 1000;

/** Recorre todas las páginas de un fetch paginado hasta agotar o llegar al límite. */
export async function traerTodo<T>(
  fetchPage: (page: number, pageSize: number) => Promise<{ data: T[]; count?: number }>,
  max = MAX_FILAS_EXPORT,
): Promise<{ filas: T[]; truncado: boolean }> {
  const filas: T[] = [];
  for (let page = 0; filas.length < max; page++) {
    const { data } = await fetchPage(page, LOTE);
    filas.push(...data);
    if (data.length < LOTE) return { filas: filas.slice(0, max), truncado: false };
  }
  return { filas: filas.slice(0, max), truncado: true };
}

export function fechaHoraLima(d = new Date()) {
  return new Intl.DateTimeFormat("es-PE", {
    timeZone: "America/Lima", dateStyle: "short", timeStyle: "short",
  }).format(d);
}

export function fmtFecha(v: string | null | undefined) {
  if (!v) return "";
  const d = new Date(v);
  if (isNaN(d.getTime())) return v;
  return new Intl.DateTimeFormat("es-PE", { timeZone: "America/Lima", dateStyle: "short" }).format(d);
}

export function construirTabla<T>(filas: T[], columnas: ColumnaExport<T>[]): Celda[][] {
  return filas.map((r) => columnas.map((c) => {
    const v = c.valor(r);
    return v === undefined ? null : v;
  }));
}

export function downloadBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url; a.download = filename;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 30_000);
}

export async function generarExcel(headers: string[], body: Celda[][]): Promise<Blob> {
  const data = [
    headers.map((h) => ({ value: h, fontWeight: "bold" as const })),
    ...body.map((row) => row.map((v) => (v === null || v === "" ? null : { value: v }))),
  ];
  return await writeExcelFile(data as any).toBlob();
}

export function generarPdf(opts: {
  titulo: string; headers: string[]; body: Celda[][]; filtros?: string; usuario?: string;
}): Blob {
  const doc = new jsPDF({ orientation: "landscape", unit: "mm", format: "a4" });
  doc.setFontSize(13); doc.text("DISFRACES JULISSA", 12, 12);
  doc.setFontSize(11); doc.text(opts.titulo.toUpperCase(), 12, 18);
  doc.setFontSize(8);
  const meta = [`Generado: ${fechaHoraLima()}`, opts.usuario ? `Usuario: ${opts.usuario}` : "", `Registros: ${opts.body.length}`]
    .filter(Boolean).join("   ·   ");
  doc.text(meta, 12, 23);
  if (opts.filtros) doc.text(doc.splitTextToSize(`Filtros: ${opts.filtros}`, 270), 12, 27);
  autoTable(doc, {
    head: [opts.headers],
    body: opts.body.map((r) => r.map((v) => (v === null ? "" : String(v)))),
    startY: opts.filtros ? 31 : 27,
    styles: { fontSize: 7, cellPadding: 1.2, overflow: "linebreak" },
    headStyles: { fillColor: [184, 80, 66], textColor: 255 },
    alternateRowStyles: { fillColor: [247, 247, 240] },
    margin: { left: 10, right: 10 },
    didDrawPage: () => {
      const n = doc.getNumberOfPages();
      doc.setFontSize(7);
      doc.text(`Página ${n}`, 285, 205, { align: "right" });
    },
  });
  return doc.output("blob");
}
