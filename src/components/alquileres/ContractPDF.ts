import jsPDF from "jspdf";
import { montosContrato } from "@/lib/comercial/contratoTransaccional";
import QRCode from "qrcode";
import { EMPRESA, textoSede } from "@/lib/constants";
import { supabase } from "@/integrations/supabase/client";
import { consultarConstanciaComercial, textoConstanciaComercial, type ConstanciaComercial } from "@/lib/comercial/consentimientoContrato";
import logoUrl from "@/assets/julissa-logo.png";
import jacketUrl from "@/assets/disfraz-icon.png";
import whatsappUrl from "@/assets/whatsapp-logo.png";

async function makeQRDataUrl(uuid?: string | null): Promise<string | null> {
  if (!uuid) return null;
  try {
    return await QRCode.toDataURL(String(uuid), {
      errorCorrectionLevel: "M",
      margin: 1,
      width: 256,
    });
  } catch {
    return null;
  }
}

// ============ Color palette (preview v3) ============
const NAVY: [number, number, number] = [31, 58, 102];      // #1F3A66
const RED: [number, number, number] = [197, 37, 44];        // #C5252C
const SOFT: [number, number, number] = [120, 120, 140];     // labels
const TEXT: [number, number, number] = [25, 25, 35];
const LIGHT_BORDER: [number, number, number] = [200, 205, 220];

// ============ Cláusulas oficiales del contrato ============
// Cláusula 6 se genera dinámicamente según el consentimiento del cliente.
const CLAUSULAS_BASE = [
  'Al retirar el disfraz, deberá dejar en garantía su DNI, brevete o pasaporte vigentes y personales, mas recibo de luz y agua. Si Ud. no acepta esta condición no podremos realizar el contrato.',
  'Al realizar su contrato Ud. debe estar seguro del disfraz que va a alquilar, la empresa no se responsabiliza por cambios ni devoluciones, por lo tanto, no se devolverá dinero, aunque solo lo haya separado. Podremos hacer valer el monto que ha dejado del alquiler para otra oportunidad. (Por tiempo indefinido).',
  'El alquiler es solo por 24 horas, en este contrato se indica la fecha de devolución del disfraz. En caso de retraso en la entrega del traje en las fechas acordadas, se cobrará el mismo valor del alquiler acordado o el 50% de este, por día de retraso, (previa autorización de gerencia) comprometiéndose el cliente a abonarlo, a la firma de este contrato.',
  'Dentro del precio del alquiler se incluye solo el servicio de lavado de las prendas post-uso, excluidos por tanto los rotos, desgarros o aquellas manchas que no puedan eliminarse con facilidad. Estos desperfectos que sean subsanables o reparables mediante un servicio de compostura, deberá ser cobrado según las condiciones de la prenda, comprometiéndose el cliente a abonarlo. En aquellos casos en los que los desperfectos o el estado del disfraz a su entrega hagan imposible su uso posterior, el cliente deberá pagar el valor íntegro del traje, descontando el precio pagado por su alquiler.',
  'El Cliente es responsable de la custodia del disfraz desde su recepción hasta su entrega en cualquiera de nuestras sedes. Por ello, el Cliente responderá en caso de la pérdida, robo o extravío del disfraz alquilado. En estos casos y mediante la firma de este contrato, el cliente autoriza expresamente a "Disfraces Comercial Julissa S.A.C" con RUC: 20451717368 a cobrar el precio íntegro del disfraz o la prenda. A este precio se le restaría el precio del alquiler que haya pagado por el disfraz o la prenda.',
];

const CLAUSULA_PROT_DATOS_SI =
  'Protección de Datos (Ley N° 29733). El cliente autoriza expresamente a Disfraces Comercial Julissa S.A.C. a tratar sus datos personales para la gestión del servicio y comunicaciones relacionadas.';
const CLAUSULA_PROT_DATOS_NO =
  'Protección de Datos (Ley N° 29733). El cliente NO autoriza el uso de sus datos personales para comunicaciones comerciales. Los datos se tratarán únicamente para la ejecución del presente contrato conforme al Art. 14.5 de la Ley N° 29733.';
const CLAUSULA_PROT_DATOS_PENDIENTE =
  'Protección de Datos (Ley N° 29733). El cliente será consultado sobre el tratamiento de sus datos personales para comunicaciones relacionadas al servicio. En cualquier caso, los datos se tratarán al menos para la ejecución del presente contrato (Art. 14.5 Ley N° 29733).';

// ============ Asset cache ============
const _assetCache: Record<string, string> = {};
async function loadAsset(url: string): Promise<string> {
  if (_assetCache[url]) return _assetCache[url];
  const res = await fetch(url);
  const blob = await res.blob();
  const data = await new Promise<string>((resolve) => {
    const r = new FileReader();
    r.onloadend = () => resolve(r.result as string);
    r.readAsDataURL(blob);
  });
  _assetCache[url] = data;
  return data;
}

// ============ Trim signature PNG to its ink bounding box ============
async function trimSignature(dataUrl: string): Promise<{ dataUrl: string; w: number; h: number } | null> {
  try {
    const img: HTMLImageElement = await new Promise((res, rej) => {
      const i = new Image();
      i.onload = () => res(i);
      i.onerror = rej;
      i.src = dataUrl;
    });
    const cw = img.naturalWidth, ch = img.naturalHeight;
    if (!cw || !ch) return null;
    const c = document.createElement("canvas");
    c.width = cw; c.height = ch;
    const cx = c.getContext("2d");
    if (!cx) return null;
    cx.drawImage(img, 0, 0);
    const px = cx.getImageData(0, 0, cw, ch).data;
    let minX = cw, minY = ch, maxX = -1, maxY = -1;
    for (let y = 0; y < ch; y++) {
      for (let x = 0; x < cw; x++) {
        const i = (y * cw + x) * 4;
        const a = px[i + 3];
        const isInk = a > 20 && !(px[i] > 240 && px[i + 1] > 240 && px[i + 2] > 240);
        if (isInk) {
          if (x < minX) minX = x;
          if (x > maxX) maxX = x;
          if (y < minY) minY = y;
          if (y > maxY) maxY = y;
        }
      }
    }
    if (maxX < 0) return null;
    const pad = 6;
    minX = Math.max(0, minX - pad);
    minY = Math.max(0, minY - pad);
    maxX = Math.min(cw - 1, maxX + pad);
    maxY = Math.min(ch - 1, maxY + pad);
    const w = maxX - minX + 1;
    const h = maxY - minY + 1;
    const out = document.createElement("canvas");
    out.width = w; out.height = h;
    out.getContext("2d")!.drawImage(c, minX, minY, w, h, 0, 0, w, h);
    return { dataUrl: out.toDataURL("image/png"), w, h };
  } catch {
    return null;
  }
}

// ============ Helpers ============
const fmt = (d: string | Date | null | undefined) =>
  d ? new Date(d).toLocaleDateString("es-PE", { day: "2-digit", month: "2-digit", year: "numeric" }) : "—";
// Para fechas seleccionadas en inputs type="date" (formato YYYY-MM-DD almacenado como ISO UTC 00:00:00).
// Extrae la parte de fecha directamente del ISO para evitar el shift de zona horaria que muestra el día anterior.
const fmtFechaSeleccionada = (d: string | null | undefined) => {
  if (!d) return "—";
  const s = String(d);
  const m = s.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (m) return `${m[3]}/${m[2]}/${m[1]}`;
  return fmt(d);
};
const fmtFechaHora = (d: string | Date | null | undefined) =>
  d ? new Date(d).toLocaleString("es-PE", { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit", hour12: false }) : "—";
const money = (v: number | null | undefined) =>
  v == null || isNaN(Number(v)) ? "____________" : `S/. ${Number(v).toFixed(2)}`;

function setFill(doc: jsPDF, c: [number, number, number]) { doc.setFillColor(c[0], c[1], c[2]); }
function setStroke(doc: jsPDF, c: [number, number, number]) { doc.setDrawColor(c[0], c[1], c[2]); }
function setText(doc: jsPDF, c: [number, number, number]) { doc.setTextColor(c[0], c[1], c[2]); }

// ============ Header (cinta superior) ============
function drawHeader(doc: jsPDF, title: string, numero: string, logo: string, whatsapp?: string, subtitle?: string) {
  const W = doc.internal.pageSize.getWidth();
  const M = 12;
  const leftTextX = M + 30;
  const companyColW = 50;
  const rightBlockLeft = W - M - 55;

  // Top border line (navy)
  setFill(doc, NAVY);
  doc.rect(0, 0, W, 1.2, "F");

  // Logo
  doc.addImage(logo, "PNG", M, 4, 26, 26, undefined, "FAST");

  // Center-left: company name (navy bold)
  setText(doc, NAVY);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(11.5);
  let companyY = 9.5;
  const companyLines = [
    ...wrapLines(doc, "DISFRACES COMERCIAL", companyColW, 11.5, "bold"),
    ...wrapLines(doc, "JULISSA S.A.C.", companyColW, 11.5, "bold"),
  ];
  companyLines.forEach((line) => {
    doc.text(line, leftTextX, companyY);
    companyY += 4.8;
  });
  doc.setFontSize(8);
  doc.text("MUÑECOS PUBLICITARIOS", leftTextX, companyY + 0.2);

  // Contact lines with mini-icons (small filled circles as marker)
  setText(doc, TEXT);
  doc.setFont("helvetica", "normal");
  doc.setFontSize(6.5);
  setFill(doc, RED);
  doc.setFontSize(6);
  const lineasSede = EMPRESA.sedes.map((s) => `${s.nombre}: ${s.direccion}`);
  [23.4, 26.1].forEach((yy, i) => {
    doc.circle(M + 31.2, yy - 0.6, 0.7, "F");
    doc.text(lineasSede[i], M + 33.5, yy);
  });
  const contactoY = 28.8;
  doc.circle(M + 31.2, contactoY - 0.6, 0.7, "F");
  let cx = M + 33.5;
  if (whatsapp) {
    try {
      doc.addImage(whatsapp, "PNG", cx, contactoY - 2.3, 2.6, 2.6, undefined, "FAST");
    } catch { /* ignore */ }
    cx += 3.2;
  }
  const telTxt = `${EMPRESA.telefono} • `;
  doc.text(telTxt, cx, contactoY);
  doc.text(wrapLines(doc, EMPRESA.web, 40, 6)[0], cx + doc.getTextWidth(telTxt), contactoY);
  doc.circle(M + 31.2, 31.5 - 0.6, 0.7, "F");
  doc.text(wrapLines(doc, EMPRESA.email, 62, 6)[0], M + 33.5, 31.5);

  // Center column: CONTRATO / PROFORMA + N°
  let titleFont = 22;
  doc.setFont("helvetica", "bold");
  doc.setFontSize(titleFont);
  let titleWidth = doc.getTextWidth(title);
  while (
    titleFont > 20 &&
    leftTextX + companyColW + 4 + titleWidth / 2 > rightBlockLeft - 3 - titleWidth / 2
  ) {
    titleFont -= 1;
    doc.setFontSize(titleFont);
    titleWidth = doc.getTextWidth(title);
  }
  const minCenterX = leftTextX + companyColW + 4 + titleWidth / 2;
  const maxCenterX = rightBlockLeft - 3 - titleWidth / 2;
  const centerX = Math.min(Math.max(W / 2 + 14, minCenterX), maxCenterX);
  setText(doc, NAVY);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(titleFont);
  doc.text(title, centerX, 14, { align: "center" });
  // Grupo "N°  000246" centrado como una sola unidad bajo CONTRATO
  doc.setFont("helvetica", "bold");
  doc.setFontSize(11);
  const labelW = doc.getTextWidth("N°");
  doc.setFontSize(15);
  const numW = doc.getTextWidth(numero);
  const gap = 3;
  const groupW = labelW + gap + numW;
  const groupStartX = centerX - groupW / 2;
  const baseY = 24.5;

  setText(doc, NAVY);
  doc.setFontSize(11);
  doc.text("N°", groupStartX, baseY);
  setText(doc, RED);
  doc.setFontSize(15);
  doc.text(numero, groupStartX + labelW + gap, baseY);

  // Optional subtitle (e.g. "N DISFRACES") centrado bajo el grupo
  if (subtitle) {
    const maxSubW = Math.max(20, (maxCenterX - minCenterX) + titleWidth - 4);
    doc.setFont("helvetica", "bold");
    doc.setFontSize(8);
    setText(doc, NAVY);
    const lines = doc.splitTextToSize(subtitle, maxSubW) as string[];
    doc.text(lines[0], centerX, 30.5, { align: "center" });
  }

  // Right column: services + RUC
  setText(doc, RED);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(9);
  doc.text("DISFRACES - VESTUARIOS", W - M, 10, { align: "right" });
  doc.text("TEATRO - CINE - TELEVISION", W - M, 14.5, { align: "right" });
  doc.text("EN 24 HORAS", W - M, 19, { align: "right" });
  // separator
  setStroke(doc, RED);
  doc.setLineWidth(0.3);
  doc.line(W - M - 50, 22, W - M, 22);
  setText(doc, NAVY);
  doc.setFontSize(10);
  doc.text(`R.U.C. ${EMPRESA.ruc}`, W - M, 26.5, { align: "right" });

  // Bottom border line
  setFill(doc, NAVY);
  doc.rect(0, 34, W, 0.6, "F");
}

// ============ Boxed section helpers ============
function roundedBox(doc: jsPDF, x: number, y: number, w: number, h: number) {
  setStroke(doc, NAVY);
  doc.setLineWidth(0.4);
  doc.roundedRect(x, y, w, h, 1.5, 1.5, "S");
}

// Wrap text helper: returns lines array
function wrapLines(doc: jsPDF, text: string, maxWidth: number, fontSize: number, style: "normal" | "bold" | "italic" = "normal"): string[] {
  doc.setFont("helvetica", style);
  doc.setFontSize(fontSize);
  if (!text) return [""];
  return doc.splitTextToSize(String(text), maxWidth) as string[];
}

// Draw a label + multi-line value with dotted underline per line.
// Returns the y offset AFTER the last line (baseline of last line).
function drawLabelValueWrap(
  doc: jsPDF,
  label: string,
  value: string,
  lx: number,
  vx: number,
  vw: number,
  yy: number,
  opts: { valueFontSize?: number; labelFontSize?: number; lineH?: number } = {}
): { endY: number; lines: number } {
  const valueFontSize = opts.valueFontSize ?? 9;
  const labelFontSize = opts.labelFontSize ?? 9.5;
  const lineH = opts.lineH ?? 4.5;

  setText(doc, NAVY);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(labelFontSize);
  doc.text(label, lx, yy);

  const lines = wrapLines(doc, value || "", vw, valueFontSize, "normal");
  setText(doc, TEXT);
  doc.setFont("helvetica", "normal");
  doc.setFontSize(valueFontSize);

  lines.forEach((ln, i) => {
    const ly = yy + i * lineH;
    doc.text(ln, vx, ly);
    setStroke(doc, LIGHT_BORDER);
    doc.setLineDashPattern([0.4, 0.6], 0);
    doc.line(vx, ly + 1, vx + vw, ly + 1);
    doc.setLineDashPattern([], 0);
  });

  return { endY: yy + (lines.length - 1) * lineH, lines: lines.length };
}

function drawClienteBox(doc: jsPDF, y: number, c: { nombre: string; telefono?: string|null; direccion?: string|null }, fecha: Date, dni: string | null, compacto = false) {
  const W = doc.internal.pageSize.getWidth();
  const M = 12;
  const lineH = 4.5;
  const rowGap = compacto ? 1.5 : 3;

  // Pre-measure each row to compute box height
  const nombreW = 100;
  const telfW = 46;
  const docW = 140;
  const dirW = 160;
  const fechaW = 60;

  const nLines = wrapLines(doc, c.nombre ?? "", nombreW, 9).length;
  const tLines = wrapLines(doc, c.telefono ?? "", telfW, 9).length;
  const row1Lines = Math.max(nLines, tLines);
  const dLines = wrapLines(doc, dni ?? "", docW, 9).length;
  const dirLines = wrapLines(doc, c.direccion ?? "", dirW, 9).length;
  const row4Lines = 1; // fecha + S/.

  const totalLines = row1Lines + dLines + dirLines + row4Lines;
  const H = 8 + totalLines * lineH + rowGap * 3 + 2;

  roundedBox(doc, M, y, W - 2 * M, H);

  // DATOS DEL CLIENTE tab (navy, top-right)
  const tabW = 70;
  setFill(doc, NAVY);
  doc.rect(W - M - tabW, y - 4, tabW, 6, "F");
  doc.triangle(W - M - tabW, y - 4, W - M - tabW - 4, y - 4, W - M - tabW, y + 2, "F");
  setText(doc, [255, 255, 255]);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(9);
  doc.text("DATOS DEL CLIENTE", W - M - tabW / 2, y, { align: "center" });

  const labelX = M + 4;
  let yy = y + 7;

  // Row 1: Nombre + Telf
  const r1a = drawLabelValueWrap(doc, "Nombre:", c.nombre ?? "", labelX, labelX + 18, nombreW, yy);
  const r1b = drawLabelValueWrap(doc, "Telf.:", c.telefono ?? "", W - M - 60, W - M - 50, telfW, yy);
  yy = Math.max(r1a.endY, r1b.endY) + lineH + rowGap - lineH;
  yy += lineH; // advance past last line
  // Row 2: Doc.
  const r2 = drawLabelValueWrap(doc, "Doc.:", dni ?? "", labelX, labelX + 12, docW, yy);
  yy = r2.endY + lineH + rowGap - lineH + lineH;
  // Row 3: Dirección
  const r3 = drawLabelValueWrap(doc, "Dirección:", c.direccion ?? "", labelX, labelX + 21, dirW, yy);
  yy = r3.endY + lineH + rowGap - lineH + lineH;
  // Row 4: Fecha
  drawLabelValueWrap(doc, "Fecha:", fmt(fecha), labelX, labelX + 14, fechaW, yy);



  return y + H;
}

function drawAlquilerDeBox(doc: jsPDF, y: number, sku: string, nombre: string, qrDataUrl?: string | null) {
  const W = doc.internal.pageSize.getWidth();
  const M = 12;
  const lineH = 4.5;

  const qrSize = 18;
  const qrSlot = qrDataUrl ? qrSize + 4 : 0; // reserva 22mm a la derecha

  const skuW = 48;
  const nombreX = M + 78;
  const nombreLabelW = 52; // "Nombre del disfraz / personaje:"
  const nombreValX = nombreX + nombreLabelW;
  const nombreValW = W - M - 3 - nombreValX - qrSlot;

  const skuLines = wrapLines(doc, sku || "", skuW, 9);
  const nomLines = wrapLines(doc, nombre || "", nombreValW, 9);
  const valueLines = Math.max(skuLines.length, nomLines.length);

  let H = 8 + valueLines * lineH + 4;
  if (qrDataUrl) H = Math.max(H, qrSize + 6);
  roundedBox(doc, M, y, W - 2 * M, H);

  setText(doc, RED);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(9.5);
  doc.text("ALQUILER DE:", M + 3, y + 5);

  const baseY = y + 13;

  // SKU
  setText(doc, NAVY);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(9);
  doc.text("DISFRAZ:", M + 3, baseY);
  setText(doc, TEXT);
  doc.setFont("helvetica", "normal");
  skuLines.forEach((ln, i) => {
    const ly = baseY + i * lineH;
    doc.text(ln, M + 22, ly);
    setStroke(doc, LIGHT_BORDER);
    doc.setLineDashPattern([0.4, 0.6], 0);
    doc.line(M + 22, ly + 1, M + 22 + skuW, ly + 1);
    doc.setLineDashPattern([], 0);
  });

  // Nombre del disfraz / personaje
  setText(doc, NAVY);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(9);
  doc.text("Nombre del disfraz / personaje:", nombreX, baseY);
  setText(doc, TEXT);
  doc.setFont("helvetica", "normal");
  nomLines.forEach((ln, i) => {
    const ly = baseY + i * lineH;
    doc.text(ln, nombreValX, ly);
    setStroke(doc, LIGHT_BORDER);
    doc.setLineDashPattern([0.4, 0.6], 0);
    doc.line(nombreValX, ly + 1, nombreValX + nombreValW, ly + 1);
    doc.setLineDashPattern([], 0);
  });

  // QR del disfraz (lado derecho, dentro del box)
  if (qrDataUrl) {
    const qrX = W - M - qrSize - 2;
    const qrY = y + (H - qrSize) / 2;
    doc.addImage(qrDataUrl, "PNG", qrX, qrY, qrSize, qrSize, undefined, "FAST");
  }

  return y + H;
}


export function detallePdfLimpio(detalles?: string | null): string {
  return String(detalles ?? "").replace(/\r\n?/g, "\n").trim();
}

function wrapDetalleLines(doc: jsPDF, detalles: string, width: number, fontSize = 8.5): string[] {
  if (!detalles) return [];
  doc.setFont("helvetica", "normal");
  doc.setFontSize(fontSize);
  return detalles.split("\n").flatMap((line) => {
    const value = line.trim();
    return value ? (doc.splitTextToSize(value, width) as string[]) : [""];
  });
}

function drawDetallesBox(doc: jsPDF, y: number, piezas: string[], jacket: string, detalles?: string | null, compacto = false) {
  const W = doc.internal.pageSize.getWidth();
  const M = 12;
  const lineH = 4.5;
  const textX = M + 46;
  const textW = W - M - 3 - textX;

  // Pre-wrap pieces to count lines
  const wrapped = piezas.length === 0
    ? [["Sin piezas registradas para este disfraz."]]
    : piezas.map((p) => wrapLines(doc, p, textW, 9));
  const totalTextLines = wrapped.reduce((acc, l) => acc + l.length, 0);
  const detalle = detallePdfLimpio(detalles);
  const detalleLines = wrapDetalleLines(doc, detalle, W - 2 * M - 8);
  const detalleH = detalleLines.length ? 6 + detalleLines.length * 4 : 0;

  // Header takes ~10mm, then lines
  const contentH = 14 + Math.max(totalTextLines, compacto ? 3 : 5) * lineH + 4 + detalleH;
  // ensure room for jacket icon (~26mm)
  const H = Math.max(compacto ? 36 : 40, contentH, 36, 35 + detalleH);

  roundedBox(doc, M, y, W - 2 * M, H);

  setText(doc, RED);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(9.5);
  doc.text("DETALLES:", M + 3, y + 5);

  doc.addImage(jacket, "PNG", M + 6, y + 8, 26, 26, undefined, "FAST");

  setText(doc, NAVY);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(9);
  doc.text("Incluye las siguientes piezas y accesorios:", M + 38, y + 11);

  setText(doc, TEXT);
  doc.setFont("helvetica", "normal");
  doc.setFontSize(9);

  let cursor = y + 17;
  if (piezas.length === 0) {
    doc.setFont("helvetica", "italic");
    setText(doc, SOFT);
    doc.text("Sin piezas registradas para este disfraz.", textX - 4, cursor);
  } else {
    wrapped.forEach((lines) => {
      setFill(doc, NAVY);
      doc.circle(M + 42, cursor - 1.2, 0.9, "F");
      setText(doc, TEXT);
      doc.setFont("helvetica", "normal");
      lines.forEach((ln, i) => {
        doc.text(ln, textX, cursor + i * lineH);
      });
      cursor += lines.length * lineH;
    });
  }

  if (detalleLines.length) {
    const detalleY = y + H - detalleH;
    setStroke(doc, LIGHT_BORDER);
    doc.setLineWidth(0.25);
    doc.line(M + 3, detalleY, W - M - 3, detalleY);
    setText(doc, NAVY);
    doc.setFont("helvetica", "bold");
    doc.setFontSize(7.5);
    doc.text("DETALLE ADICIONAL:", M + 4, detalleY + 4);
    setText(doc, TEXT);
    doc.setFont("helvetica", "normal");
    doc.setFontSize(8.5);
    detalleLines.forEach((line, index) => doc.text(line || " ", M + 34, detalleY + 4 + index * 4));
  }

  return y + H;
}

function measureOrDrawDetalleAdicional(doc: jsPDF, y: number, detalles: string | null | undefined, draw: boolean): number {
  const W = doc.internal.pageSize.getWidth();
  const M = 12;
  const detalle = detallePdfLimpio(detalles);
  if (!detalle) return 0;
  const lines = wrapDetalleLines(doc, detalle, W - 2 * M - 40);
  const H = Math.max(11, 7 + lines.length * 4);
  if (!draw) return H;

  roundedBox(doc, M, y, W - 2 * M, H);
  setText(doc, RED);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(8.5);
  doc.text("DETALLES:", M + 3, y + 5);
  setText(doc, TEXT);
  doc.setFont("helvetica", "normal");
  doc.setFontSize(8.5);
  lines.forEach((line, index) => doc.text(line || " ", M + 27, y + 5 + index * 4));
  return H;
}

function drawMontosRow(
  doc: jsPDF,
  y: number,
  total: number|null|undefined,
  aCuenta: number|null|undefined,
  garantia: number|null|undefined,
  garantiaTipo?: string|null,
  garantiaDoc?: string|null,
  medioPago?: string|null,
  importeOriginal?: number|null,
  descuento?: number|null,
) {
  const montos = montosContrato(total, importeOriginal, descuento);
  const W = doc.internal.pageSize.getWidth();
  const M = 12;
  // bodyH se ajusta más alto cuando hay 2 garantías para evitar texto pegado
  const tiposCount = (garantiaTipo ?? "").split(/[,;\/]/).map(s => s.trim()).filter(Boolean).length;
  const bodyH = tiposCount > 1 ? 30 : 22;
  const hasMedio = !!(medioPago && String(medioPago).trim());
  const footerH = hasMedio ? 6 : 0;
  const H = bodyH + footerH;
  const totalW = W - 2 * M;
  const colW = totalW / 4;
  roundedBox(doc, M, y, totalW, H);

  // Vertical separators (sólo dentro del cuerpo)
  setStroke(doc, LIGHT_BORDER);
  doc.setLineWidth(0.3);
  for (let i = 1; i < 4; i++) doc.line(M + colW * i, y + 1, M + colW * i, y + bodyH - 1);

  // Parse multi-tipos (CSV, máx 2)
  const tipoLabelMap: Record<string, string> = {
    dni: "DNI",
    brevete: "BREVETE",
    pasaporte: "PASAPORTE",
    efectivo: "EFECTIVO",
    otro: "OTRO",
  };
  const tipos = (garantiaTipo ?? "")
    .split(/[,;\/]/)
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean)
    .slice(0, 2);

  const buildLines = (): Array<{ tipo: string; detalle: string }> => {
    if (tipos.length === 0) {
      // Nada capturado todavía → contrato preliminar (garantía se registra al RECIBÍ)
      const noData = (garantia == null || Number(garantia) === 0)
        && !(garantiaDoc && String(garantiaDoc).trim());
      if (noData) return [{ tipo: "PENDIENTE", detalle: "DE ENTREGA" }];
      return [{ tipo: "—", detalle: money(garantia) }];
    }
    return tipos.map((t) => {
      const label = tipoLabelMap[t] ?? t.toUpperCase();
      if (t === "efectivo") return { tipo: label, detalle: money(garantia) };
      return { tipo: label, detalle: `N° ${garantiaDoc && String(garantiaDoc).trim() ? garantiaDoc : "—"}` };
    });
  };
  const garantiaLines = buildLines();
  const isMulti = garantiaLines.length > 1;

  const cols: Array<{ label: string; value: string; valueLine2?: string; multi?: typeof garantiaLines }> = [
    montos.conDescuento
      ? { label: "TOTAL", value: money(total), valueLine2: `${money(montos.original)} - DSCTO ${money(montos.descuento)}` }
      : { label: "TOTAL", value: money(total) },
    { label: "PAGADO", value: money(aCuenta) },
    { label: "SALDO", value: money(Math.max(0, (total ?? 0) - (aCuenta ?? 0))) },
    isMulti
      ? { label: "GARANTÍA", value: "", multi: garantiaLines }
      : { label: "GARANTÍA", value: garantiaLines[0].tipo, valueLine2: garantiaLines[0].detalle },
  ];

  // Centro vertical del cuerpo para alinear valores únicos cuando bodyH es variable
  const midY = y + bodyH / 2;

  cols.forEach((c, i) => {
    const cx = M + colW * i + colW / 2;
    setText(doc, NAVY);
    doc.setFont("helvetica", "bold");
    doc.setFontSize(9);
    doc.text(c.label, cx, y + 6, { align: "center" });

    if (c.multi) {
      const maxW = colW - 4;
      const truncate = (s: string) => {
        let line = s;
        while (doc.getTextWidth(line) > maxW && line.length > 4) line = line.slice(0, -2);
        return line !== s ? line.slice(0, -1) + "…" : line;
      };
      // Distribuye las 2 entradas con espacio respiración: bloque por entrada de ~9mm
      const blockH = 9;
      const totalBlocks = c.multi.length * blockH;
      const startY = y + 10 + ((bodyH - 10) - totalBlocks) / 2;
      c.multi.forEach((entry, idx) => {
        const baseY = startY + idx * blockH;
        setText(doc, RED);
        doc.setFont("helvetica", "bold");
        doc.setFontSize(9);
        doc.text(truncate(entry.tipo), cx, baseY, { align: "center" });
        setText(doc, TEXT);
        doc.setFont("helvetica", "normal");
        doc.setFontSize(8);
        doc.text(truncate(entry.detalle), cx, baseY + 4, { align: "center" });
      });
    } else {
      setText(doc, RED);
      doc.setFont("helvetica", "bold");
      if (c.valueLine2) {
        doc.setFontSize(10);
        doc.text(c.value, cx, midY - 1, { align: "center" });
        doc.setFont("helvetica", "normal");
        doc.setFontSize(8.5);
        setText(doc, TEXT);
        const maxW = colW - 4;
        let line2 = c.valueLine2;
        while (doc.getTextWidth(line2) > maxW && line2.length > 4) line2 = line2.slice(0, -2);
        if (line2 !== c.valueLine2) line2 = line2.slice(0, -1) + "…";
        doc.text(line2, cx, midY + 4.5, { align: "center" });
      } else {
        doc.setFontSize(11);
        doc.text(c.value, cx, midY + 2, { align: "center" });
      }
    }
  });

  // Franja inferior MEDIO DE PAGO dentro del recuadro
  if (hasMedio) {
    setStroke(doc, LIGHT_BORDER);
    doc.setLineWidth(0.3);
    doc.line(M, y + bodyH, M + totalW, y + bodyH);
    setText(doc, NAVY);
    doc.setFont("helvetica", "bold");
    doc.setFontSize(9);
    doc.text(`MEDIO DE PAGO: ${medioPago}`, M + totalW / 2, y + bodyH + 4, { align: "center" });
  }

  return y + H;
}

export interface PagoPDF {
  fecha: string;
  medio: string | null;
  monto: number;
}

/** Línea compacta con el detalle de pagos del contrato (fecha · medio · monto). */
function drawPagosLinea(doc: jsPDF, y: number, pagos: PagoPDF[]): number {
  if (!pagos.length) return y;
  const W = doc.internal.pageSize.getWidth();
  const M = 12;
  const texto =
    "PAGOS: " +
    pagos
      .map((p) => `${p.fecha}${p.medio ? ` ${p.medio}` : ""} ${money(p.monto)}`)
      .join("   |   ");
  doc.setFont("helvetica", "normal");
  doc.setFontSize(7.5);
  const lines = (doc.splitTextToSize(texto, W - 2 * M - 4) as string[]).slice(0, 2);
  setText(doc, SOFT);
  lines.forEach((ln, i) => doc.text(ln, M + 2, y + 3 + i * 3.2));
  return y + 3 + lines.length * 3.2;
}

/** Línea con la sede de recojo y devolución (se omite si el contrato no tiene sede). */
function drawSedeLinea(doc: jsPDF, y: number, sede: string | null | undefined): number {
  const txt = textoSede(sede);
  if (!txt) return y;
  const M = 12;
  doc.setFontSize(8);
  doc.setFont("helvetica", "bold");
  setText(doc, NAVY);
  const label = "SEDE DE RECOJO Y DEVOLUCIÓN: ";
  doc.text(label, M + 2, y + 3.4);
  doc.setFont("helvetica", "normal");
  setText(doc, TEXT);
  doc.text(`${txt}.`, M + 3 + doc.getTextWidth(label), y + 3.4);
  return y + 4.4;
}

export type EstadoSello = "CANCELADO" | "PENDIENTE" | "ANULADO";

/** Sello grande en diagonal que certifica el estado de pago del contrato. */
function drawSelloEstadoPago(
  doc: jsPDF,
  estado: EstadoSello,
  saldoPendiente: number,
  fecha?: string | null,
) {
  const W = doc.internal.pageSize.getWidth();
  const H = doc.internal.pageSize.getHeight();
  const texto =
    estado === "CANCELADO" ? "CANCELADO" : estado === "ANULADO" ? "ANULADO" : "PENDIENTE DE PAGO";
  const color: [number, number, number] =
    estado === "CANCELADO" ? [16, 122, 66] : estado === "ANULADO" ? [90, 90, 100] : RED;

  const gs = (doc as any).GState ? new (doc as any).GState({ opacity: 0.16 }) : null;
  if (gs) (doc as any).setGState(gs);

  setText(doc, color);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(estado === "PENDIENTE" ? 40 : 58);
  doc.text(texto, W / 2, H / 2, { align: "center", angle: 30 });

  doc.setFontSize(14);
  const sub =
    estado === "CANCELADO"
      ? `PAGADO AL 100%${fecha ? ` · ${fecha}` : ""}`
      : estado === "ANULADO"
        ? "CONTRATO ANULADO"
        : `SALDO ${money(saldoPendiente)}`;
  doc.text(sub, W / 2, H / 2 + 14, { align: "center", angle: 30 });

  if (gs) (doc as any).setGState(new (doc as any).GState({ opacity: 1 }));
  setText(doc, TEXT);
}

/** Decide y dibuja el sello del contrato según su estado de pago. */
function aplicarSello(doc: jsPDF, c: ContractData) {
  const total = Number(c.total ?? 0);
  const pagado = Number(c.a_cuenta ?? 0);
  const saldoPend = Math.max(0, Math.round((total - pagado) * 100) / 100);
  if (String(c.estado_alquiler ?? "").toLowerCase() === "anulado") {
    drawSelloEstadoPago(doc, "ANULADO", saldoPend);
    return;
  }
  if (total > 0 && saldoPend <= 0.009) {
    const ultima = c.pagos?.length ? c.pagos[c.pagos.length - 1].fecha : null;
    drawSelloEstadoPago(doc, "CANCELADO", 0, ultima);
    return;
  }
  if (saldoPend > 0) drawSelloEstadoPago(doc, "PENDIENTE", saldoPend);
}

async function fetchPagosContrato(numeroContrato: string): Promise<PagoPDF[]> {
  if (!numeroContrato) return [];
  const { data, error } = await supabase
    .from("alquiler_pagos")
    .select("monto, medio_pago, created_at, anulado_at")
    .eq("numero_contrato", numeroContrato)
    .is("anulado_at", null)
    .order("created_at", { ascending: true });
  if (error || !data) return [];
  return (data as any[]).map((p) => ({
    fecha: new Date(p.created_at).toLocaleDateString("es-PE"),
    medio: p.medio_pago ?? null,
    monto: Number(p.monto ?? 0),
  }));
}

function drawFechasRow(doc: jsPDF, y: number, recoge: string|null|undefined, devuelve: string|null|undefined) {
  const W = doc.internal.pageSize.getWidth();
  const M = 12;
  const totalW = W - 2 * M;
  const colW = totalW / 2;
  const lineH = 4;
  const innerPad = 3;

  const recLines = [fmtFechaSeleccionada(recoge)];
  const devLines = [fmtFechaSeleccionada(devuelve)];
  const maxLines = Math.max(recLines.length, devLines.length);

  const H = 8 + maxLines * lineH + 4;
  roundedBox(doc, M, y, totalW, H);

  setStroke(doc, LIGHT_BORDER);
  doc.setLineWidth(0.3);
  doc.line(M + colW, y + 1, M + colW, y + H - 1);

  const cols: Array<{ label: string; sub?: string; lines: string[] }> = [
    { label: "RECOGE", sub: "(Fecha y Hora):", lines: recLines },
    { label: "DEVUELVE", sub: "(Fecha y Hora):", lines: devLines },
  ];

  cols.forEach((c, i) => {
    const x = M + colW * i + innerPad;
    const innerW = colW - innerPad * 2;

    setText(doc, NAVY);
    doc.setFont("helvetica", "bold");
    doc.setFontSize(8.5);
    doc.text(c.label, x, y + 5);
    if (c.sub) {
      const lw = doc.getTextWidth(c.label);
      setText(doc, SOFT);
      doc.setFont("helvetica", "normal");
      doc.setFontSize(7.5);
      doc.text(c.sub, x + lw + 1, y + 5);
    }

    setText(doc, TEXT);
    doc.setFont("helvetica", "normal");
    doc.setFontSize(9);
    const baseY = y + 9 + lineH;
    c.lines.forEach((ln, j) => {
      const ly = baseY + j * lineH;
      doc.text(ln, x, ly);
      setStroke(doc, LIGHT_BORDER);
      doc.setLineDashPattern([0.4, 0.6], 0);
      doc.line(x, ly + 1, x + innerW, ly + 1);
      doc.setLineDashPattern([], 0);
    });
  });

  return y + H;
}

/** Niveles de compactación de las condiciones para que el pie quepa en la hoja. */
const CONDICIONES_NIVELES = [
  { fs: 6.8, lineH: 2.6, itemGap: 0.3 },
  { fs: 6.8, lineH: 2.4, itemGap: 0.1 },
  { fs: 6.3, lineH: 2.25, itemGap: 0.1 },
  { fs: 5.9, lineH: 2.1, itemGap: 0 },
  { fs: 5.6, lineH: 2.0, itemGap: 0 },
  { fs: 5.3, lineH: 1.9, itemGap: 0 },
  { fs: 5.0, lineH: 1.8, itemGap: 0 },
  { fs: 4.7, lineH: 1.7, itemGap: 0 },
]
/** Distancia desde la línea de firma hasta la base del agradecimiento + margen. */
export const FIRMAS_ALTO_PIE = 24;
export const FIRMAS_Y_MIN = 268;
export const PAGE_MARGEN_INFERIOR = 4;
/** Alto máximo del trazo de firma, que se dibuja hacia arriba desde la línea. */
export const FIRMA_ALTO_IMG = 16;
export const FIRMA_ALTO_IMG_MIN = 9;

/** Calcula la línea de firma y el alto permitido del trazo para que no pise los términos. */
export function calcularPosicionFirmas(finTerminos: number, maxFirmasY: number) {
  const ideal = Math.min(Math.max(finTerminos + FIRMA_ALTO_IMG + 1, FIRMAS_Y_MIN), maxFirmasY);
  // Regla fija: la línea nunca sube por encima de la nota + alto mínimo del trazo.
  const firmasY = Math.max(ideal, finTerminos + FIRMA_ALTO_IMG_MIN + 1);
  const firmaMaxH = Math.max(0, Math.min(FIRMA_ALTO_IMG, firmasY - finTerminos - 1));
  return { firmasY, firmaMaxH };
}

/**
 * Dibuja condiciones + firmas garantizando que el pie (DNI, fecha/hora,
 * agradecimiento) quede dentro de la hoja. Compacta las condiciones si hace falta.
 */
export async function drawCondicionesYFirmas(
  doc: jsPDF,
  y: number,
  aceptaDatos: boolean | null,
  firmasOpts: Parameters<typeof drawFirmas>[2],
  opts?: { soloMedir?: boolean; constanciaComercial?: string | null },
): Promise<boolean> {
  const constancia = opts?.constanciaComercial ?? null;
  const pageH = doc.internal.pageSize.getHeight();
  const maxFirmasY = pageH - PAGE_MARGEN_INFERIOR - FIRMAS_ALTO_PIE;
  let nivel = 0;
  for (; nivel < CONDICIONES_NIVELES.length - 1; nivel++) {
    const fin = drawCondiciones(doc, y, aceptaDatos, nivel, true, constancia);
    if (fin + FIRMA_ALTO_IMG_MIN + 1 <= maxFirmasY) break;
  }
  const finPrueba = drawCondiciones(doc, y, aceptaDatos, nivel, true, constancia);
  const cabe = finPrueba + FIRMA_ALTO_IMG_MIN + 1 <= maxFirmasY;
  if (!cabe && opts?.soloMedir) return false;
  const fin = drawCondiciones(doc, y, aceptaDatos, nivel, false, constancia);
  const { firmasY, firmaMaxH } = calcularPosicionFirmas(fin, maxFirmasY);
  await drawFirmas(doc, firmasY, { ...firmasOpts, firmaMaxH });
  return cabe;
}

function drawCondiciones(doc: jsPDF, y: number, aceptaDatos?: boolean | null, nivel = 0, dryRun = false, constanciaComercial: string | null = null) {
  const W = doc.internal.pageSize.getWidth();
  const M = 12;
  const { fs, lineH, itemGap } = CONDICIONES_NIVELES[nivel] ?? CONDICIONES_NIVELES[0];
  const realText = doc.text.bind(doc);
  if (dryRun) (doc as unknown as { text: unknown }).text = () => doc;
  try {

  let cursor = y;

  setText(doc, RED);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(9);
  doc.text("TÉRMINOS Y CONDICIONES", M, cursor);
  cursor += 3.4;

  setText(doc, NAVY);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(8);
  doc.text("Sres. Clientes.", M, cursor);
  cursor += 3.2;

  setText(doc, NAVY);
  doc.setFontSize(fs);

  const clausulaProtDatos =
    aceptaDatos === true
      ? CLAUSULA_PROT_DATOS_SI
      : aceptaDatos === false
        ? CLAUSULA_PROT_DATOS_NO
        : CLAUSULA_PROT_DATOS_PENDIENTE;
  const CLAUSULAS = [...CLAUSULAS_BASE, clausulaProtDatos];

  CLAUSULAS.forEach((cl, i) => {
    const num = `${i + 1}.`;
    doc.setFont("helvetica", "normal");
    const txt = doc.splitTextToSize(cl, W - 2 * M - 8) as string[];
    doc.setFont("helvetica", "bold");
    doc.text(num, M + 2, cursor);
    doc.setFont("helvetica", "normal");
    txt.forEach((ln, k) => doc.text(ln, M + 7, cursor + k * lineH));
    cursor += txt.length * lineH + itemGap;
  });


  // Nota de conformidad (negro, negrita) justo debajo del punto 5
  cursor += 1.5;
  setText(doc, TEXT);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(7);
  const nota = "Al firmar, el cliente declara haber leído y aceptado los Términos y Condiciones del presente contrato en señal de conformidad.";
  const notaLines = doc.splitTextToSize(nota, W - 2 * M) as string[];
  notaLines.forEach((ln, k) => doc.text(ln, W / 2, cursor + k * 2.8, { align: "center" }));
  cursor += notaLines.length * 2.8;

  // Constancia opcional: solo en contratos donde el cliente marcó la autorización comercial.
  if (constanciaComercial) {
    cursor += 0.8;
    doc.setFont("helvetica", "normal");
    doc.setFontSize(6.5);
    const cLines = doc.splitTextToSize(constanciaComercial, W - 2 * M) as string[];
    cLines.forEach((ln, k) => doc.text(ln, W / 2, cursor + k * 2.6, { align: "center" }));
    cursor += cLines.length * 2.6;
  }

  return cursor + 1;
  } finally {
    if (dryRun) (doc as unknown as { text: unknown }).text = realText;
  }
}



async function drawFirmas(
  doc: jsPDF,
  y: number,
  opts?: {
    // ACEPTADO (cliente titular del contrato, al reservar)
    firmaClienteDataUrl?: string | null;
    clienteNombre?: string | null;
    clienteDni?: string | null;
    firmaClienteAt?: string | null;
    // RECIBÍ (quien recoge físicamente)
    firmaRecibiDataUrl?: string | null;
    recogeNombre?: string | null;
    recogeDocTipo?: string | null;
    recogeDocNumero?: string | null;
    recogeRelacion?: string | null;
    firmaRecibiAt?: string | null;
    firmaMaxH?: number;
  },
) {
  const W = doc.internal.pageSize.getWidth();
  const M = 12;
  const leftCx = M + 50;
  const rightCx = W - M - 50;

  // Pre-recortar firmas para eliminar el espacio en blanco del pad
  const [trimAceptado, trimRecibi] = await Promise.all([
    opts?.firmaClienteDataUrl ? trimSignature(opts.firmaClienteDataUrl) : Promise.resolve(null),
    opts?.firmaRecibiDataUrl ? trimSignature(opts.firmaRecibiDataUrl) : Promise.resolve(null),
  ]);

  const drawSide = (
    cx: number,
    titulo: "Aceptado" | "Recibí",
    firmaTrim: { dataUrl: string; w: number; h: number } | null,
    nombre: string | null | undefined,
    docTipo: string | null | undefined,
    docNumero: string | null | undefined,
    relacion: string | null | undefined,
    firmaAt: string | null | undefined,
  ) => {
    // Imagen de firma: centrada horizontalmente sobre la línea y apoyada sobre ella
    if (firmaTrim) {
      try {
        const maxW = 58;
        const maxH = opts?.firmaMaxH ?? FIRMA_ALTO_IMG;
        const aspect = firmaTrim.w / firmaTrim.h;
        let w = maxW;
        let h = w / aspect;
        if (h > maxH) { h = maxH; w = h * aspect; }
        // Bottom 1.5mm por debajo de la línea → el trazo se apoya visualmente sobre ella
        doc.addImage(firmaTrim.dataUrl, "PNG", cx - w / 2, y - h + 1.5, w, h, undefined, "FAST");
      } catch { /* ignore */ }
    }

    // Línea
    setStroke(doc, TEXT);
    doc.setLineWidth(0.4);
    doc.line(cx - 35, y, cx + 35, y);

    // Título
    setText(doc, NAVY);
    doc.setFont("helvetica", "bold");
    doc.setFontSize(9.5);
    doc.text(titulo, cx, y + 5, { align: "center" });

    // Nombre (bold)
    setText(doc, TEXT);
    doc.setFont("helvetica", "bold");
    doc.setFontSize(8);
    const nombreTxt = (nombre ?? "—").toString().toUpperCase();
    const nombreLines = wrapLines(doc, nombreTxt, 68, 8, "bold");
    doc.text(nombreLines[0], cx, y + 9, { align: "center" });

    // Tipo + N° doc
    setText(doc, TEXT);
    doc.setFont("helvetica", "normal");
    doc.setFontSize(7.8);
    const tipoLbl = (docTipo ?? "DNI").toString().toUpperCase();
    const docTxt = `${tipoLbl} N°: ${docNumero ?? "—"}`;
    doc.text(docTxt, cx, y + 13, { align: "center" });

    // Relación (solo en RECIBÍ, si no es TITULAR)
    let lineY = y + 16.5;
    if (titulo === "Recibí" && relacion && relacion.toUpperCase() !== "TITULAR") {
      setText(doc, SOFT);
      doc.setFont("helvetica", "italic");
      doc.setFontSize(7);
      doc.text(`Relación: ${relacion.toUpperCase()}`, cx, lineY, { align: "center" });
      lineY += 3.2;
    }

    // Timestamp de firma (fecha y hora exacta)
    if (firmaAt && firmaTrim) {
      setText(doc, SOFT);
      doc.setFont("helvetica", "italic");
      doc.setFontSize(7);
      const prefix = titulo === "Aceptado" ? "Firmado" : "Recibido";
      doc.text(`${prefix}: ${fmtFechaHora(firmaAt)}`, cx, lineY, { align: "center" });
    } else if (titulo === "Recibí" && !firmaTrim) {
      setText(doc, SOFT);
      doc.setFont("helvetica", "italic");
      doc.setFontSize(6.8);
      doc.text("Pendiente de firma al recoger", cx, lineY, { align: "center" });
    }
  };

  drawSide(
    leftCx, "Aceptado",
    trimAceptado,
    opts?.clienteNombre ?? null,
    "DNI",
    opts?.clienteDni ?? null,
    "TITULAR",
    opts?.firmaClienteAt ?? null,
  );
  drawSide(
    rightCx, "Recibí",
    trimRecibi,
    opts?.recogeNombre ?? opts?.clienteNombre ?? null,
    opts?.recogeDocTipo ?? "DNI",
    opts?.recogeDocNumero ?? opts?.clienteDni ?? null,
    opts?.recogeRelacion ?? "TITULAR",
    opts?.firmaRecibiAt ?? null,
  );

  // Footer
  setText(doc, RED);
  doc.setFont("helvetica", "italic");
  doc.setFontSize(10.5);
  doc.text("¡Gracias por su preferencia!", W / 2, y + 24, { align: "center" });
}

// ============ Payload types ============
export interface ContractData {
  numero_contrato: string;
  cliente: { nombre: string; telefono?: string|null; direccion?: string|null; dni?: string|null; acepta_datos_personales?: boolean|null };
  garantia_tipo?: string|null;
  garantia_doc?: string|null;
  garantia_monto?: number|null;
  /** Si la garantía la deja una persona distinta del cliente, su nombre se imprime aquí. */
  garantia_titular_nombre?: string|null;
  /** "TITULAR" | "QUIEN_RECOGE" | "TERCERO" */
  garantia_titular_relacion?: string|null;
  medio_pago?: string|null;
  /** "BRENA" | "LINCE" — sede de recojo y devolución. */
  sede_recojo?: string|null;
  fecha: Date;
  sku: string;
  nombre_disfraz: string;
  piezas: string[];
  total?: number|null;
  a_cuenta?: number|null;
  /** Comercial V4: importes guardados en el contrato (no se recalculan al imprimir). */
  importe_original?: number|null;
  descuento?: number|null;
  /** Pagos vigentes del contrato (para el detalle y el sello CANCELADO). */
  pagos?: PagoPDF[];
  /** Estado del alquiler: si es "anulado" el sello del PDF lo refleja. */
  estado_alquiler?: string|null;
  actividad?: string|null;
  detalles?: string|null;
  fecha_recoge?: string|null;
  fecha_devuelve?: string|null;
  notas_traslado?: string|null;
  disfraz_id?: string|null;
  // ACEPTADO
  firma_cliente?: string|null;
  firma_cliente_at?: string|null;
  // RECIBÍ
  firma_recibi?: string|null;
  firma_recibi_at?: string|null;
  recoge_nombre?: string|null;
  recoge_doc_tipo?: string|null;
  recoge_doc_numero?: string|null;
  recoge_relacion?: string|null;
  /** Constancia de la autorización comercial marcada al firmar; ausente en contratos sin ella. */
  autorizacion_comercial?: ConstanciaComercial | null;
}

// ============ CONTRATO ============
async function buildContratoDocSingle(c: ContractData, gap = 3): Promise<jsPDF> {
  const [logo, jacket, whatsapp, qrDataUrl] = await Promise.all([
    loadAsset(logoUrl),
    loadAsset(jacketUrl),
    loadAsset(whatsappUrl),
    makeQRDataUrl(c.disfraz_id),
  ]);
  const doc = new jsPDF({ unit: "mm", format: "a4", orientation: "portrait", compress: true });

  drawHeader(doc, "CONTRATO", c.numero_contrato, logo, whatsapp);

  let y = 42;
  y = drawClienteBox(doc, y, c.cliente, c.fecha, c.cliente.dni ?? null, gap < 3);
  y += gap;
  y = drawAlquilerDeBox(doc, y, c.sku, c.nombre_disfraz, qrDataUrl);
  y += gap;
  y = drawDetallesBox(doc, y, c.piezas, jacket, c.detalles, gap < 3);
  y += gap;
  y = drawMontosRow(doc, y, c.total, c.a_cuenta, c.garantia_monto, c.garantia_tipo, c.garantia_doc, c.medio_pago, c.importe_original, c.descuento);
  y = drawPagosLinea(doc, y, c.pagos ?? []);
  y = drawSedeLinea(doc, y, c.sede_recojo);
  y += gap;
  y = drawFechasRow(doc, y, c.fecha_recoge, c.fecha_devuelve);
  y += gap < 3 ? 4 : 5;


  if (c.notas_traslado) {
    const W = doc.internal.pageSize.getWidth();
    const M = 12;
    doc.setFont("helvetica", "bold");
    doc.setFontSize(8);
    const lines = doc.splitTextToSize(c.notas_traslado, W - 2 * M - 4) as string[];
    const bannerH = Math.max(6, 3 + lines.length * 3.6);
    setFill(doc, [255, 243, 205]);
    doc.rect(M, y, W - 2 * M, bannerH, "F");
    setText(doc, [133, 100, 4]);
    lines.forEach((ln, i) => doc.text(ln, M + 2, y + 4 + i * 3.6));
    y += bannerH + 2;
  }

  // Forzar contenido en una sola página: condiciones + firmas al pie
  const cabe = await drawCondicionesYFirmas(doc, y, c.cliente.acepta_datos_personales ?? null, {
    firmaClienteDataUrl: c.firma_cliente ?? null,
    clienteNombre: c.cliente.nombre ?? null,
    clienteDni: c.cliente.dni ?? null,
    firmaClienteAt: c.firma_cliente_at ?? null,
    firmaRecibiDataUrl: c.firma_recibi ?? null,
    recogeNombre: c.recoge_nombre ?? null,
    recogeDocTipo: c.recoge_doc_tipo ?? null,
    recogeDocNumero: c.recoge_doc_numero ?? null,
    recogeRelacion: c.recoge_relacion ?? null,
    firmaRecibiAt: c.firma_recibi_at ?? null,
  }, { soloMedir: gap > 2, constanciaComercial: c.autorizacion_comercial ? textoConstanciaComercial(c.autorizacion_comercial) : null });
  if (!cabe && gap > 2) return buildContratoDocSingle(c, 2);

  aplicarSello(doc, c);

  return doc;
}

async function generarContratoPDFAsync(c: ContractData): Promise<void> {
  const doc = await buildContratoDocSingle(c);
  doc.save(`Contrato-${c.numero_contrato}.pdf`);
}

export function generarContratoPDF(c: ContractData): void {
  void generarContratoPDFAsync(c);
}


// (PROFORMA eliminado: el contrato único cubre los dos momentos ACEPTADO/RECIBÍ)

// ============ Helpers desde alquiler (con fetch de piezas) ============
export interface AlquilerForPDF {
  numero_contrato: string;
  disfraz_id: string;
  fecha_recoge?: string|null;
  fecha_devuelve?: string|null;
  total?: number|null;
  a_cuenta?: number|null;
  importe_original?: number|null;
  descuento?: number|null;
  estado?: string|null;
  garantia?: number|null;
  garantia_tipo?: string|null;
  garantia_doc?: string|null;
  garantia_titular_nombre?: string|null;
  garantia_titular_relacion?: string|null;
  medio_pago?: string|null;
  /** "BRENA" | "LINCE" — sede de recojo y devolución. */
  sede_recojo?: string|null;
  actividad?: string|null;
  detalles?: string|null;
  created_at?: string;
  firma_cliente?: string|null;
  firma_cliente_at?: string|null;
  firma_recibi?: string|null;
  firma_recibi_at?: string|null;
  recoge_nombre?: string|null;
  recoge_doc_tipo?: string|null;
  recoge_doc_numero?: string|null;
  recoge_relacion?: string|null;
  autorizacion_comercial?: ConstanciaComercial | null;
  disfraces?: { sku: string; nombre: string; talla?: string|null } | null;
  clientes?: { nombre: string; dni?: string|null; telefono?: string|null; direccion?: string|null; acepta_datos_personales?: boolean|null } | null;
  contratos?: { cliente_nombre_snapshot: string; cliente_dni_snapshot?: string|null; cliente_telefono_snapshot?: string|null; cliente_direccion_snapshot?: string|null; cliente_acepta_datos_snapshot?: boolean|null } | null;
}

async function fetchPiezas(disfrazId: string): Promise<string[]> {
  if (!disfrazId) return [];
  const { data, error } = await supabase
    .from("piezas")
    .select("nombre_pieza, orden")
    .eq("disfraz_id", disfrazId)
    .order("orden", { ascending: true });
  if (error || !data) return [];
  return data.map((p: any) => String(p.nombre_pieza ?? "").trim()).filter(Boolean);
}

async function baseFromAlquiler(a: AlquilerForPDF): Promise<ContractData> {
  const piezas = await fetchPiezas(a.disfraz_id);
  const talla = a.disfraces?.talla ? ` (Talla ${a.disfraces.talla})` : "";
  return {
    numero_contrato: a.numero_contrato,
    cliente: {
      nombre: a.contratos?.cliente_nombre_snapshot ?? "—",
      telefono: a.contratos?.cliente_telefono_snapshot ?? null,
      direccion: a.contratos?.cliente_direccion_snapshot ?? null,
      dni: a.contratos?.cliente_dni_snapshot ?? null,
      acepta_datos_personales: a.contratos?.cliente_acepta_datos_snapshot ?? null,
    },
    garantia_tipo: a.garantia_tipo ?? null,
    medio_pago: a.medio_pago ?? null,
    sede_recojo: a.sede_recojo ?? null,
    garantia_doc: a.garantia_doc ?? null,
    garantia_monto: a.garantia ?? null,
    garantia_titular_nombre: a.garantia_titular_nombre ?? null,
    garantia_titular_relacion: a.garantia_titular_relacion ?? null,
    fecha: a.created_at ? new Date(a.created_at) : new Date(),
    sku: a.disfraces?.sku ?? "—",
    nombre_disfraz: a.disfraces ? `${a.disfraces.nombre}${talla}` : "—",
    piezas,
    total: a.total ?? null,
    a_cuenta: a.a_cuenta ?? null,
    importe_original: a.importe_original ?? null,
    descuento: a.descuento ?? null,
    estado_alquiler: a.estado ?? null,
    actividad: a.actividad ?? null,
    detalles: a.detalles ?? null,
    fecha_recoge: a.fecha_recoge ?? null,
    fecha_devuelve: a.fecha_devuelve ?? null,
    disfraz_id: a.disfraz_id ?? null,
    firma_cliente: a.firma_cliente ?? null,
    firma_cliente_at: a.firma_cliente_at ?? null,
    firma_recibi: a.firma_recibi ?? null,
    firma_recibi_at: a.firma_recibi_at ?? null,
    recoge_nombre: a.recoge_nombre ?? null,
    recoge_doc_tipo: a.recoge_doc_tipo ?? null,
    recoge_doc_numero: a.recoge_doc_numero ?? null,
    recoge_relacion: a.recoge_relacion ?? null,
    autorizacion_comercial: a.autorizacion_comercial ?? null,
  };
}

export function generarContratoPDFFromAlquiler(
  a: AlquilerForPDF,
  extra?: { notas_traslado?: string|null }
): void {
  void (async () => {
    const base = await baseFromAlquiler(a);
    await generarContratoPDFAsync({ ...base, notas_traslado: extra?.notas_traslado ?? null });
  })();
}


// ============ Tabla de disfraces (modo multi) ============
type TablaConfig = { font: number; lineH: number; piezasMaxLines: number; omitPiezas?: boolean };
type TablaItem = { sku: string; nombre: string; talla: string; piezas: string[]; qr: string | null };

function measureOrDrawTabla(
  doc: jsPDF,
  y: number,
  items: TablaItem[],
  cfg: TablaConfig,
  draw: boolean,
): number {
  const W = doc.internal.pageSize.getWidth();
  const M = 12;
  const totalW = W - 2 * M;
  // # | SKU | NOMBRE | TALLA | PIEZAS | QR
  const colW = [8, 22, 56, 14, 0, 16];
  colW[4] = totalW - (colW[0] + colW[1] + colW[2] + colW[3] + colW[5]);
  const R = 1.5; // radio de la caja externa, para no cruzar las curvas

  const headerH = 6.5;
  const padX = 1.6;
  const padY = 2.4;
  const lineH = cfg.lineH;
  const minRowH = 15; // espacio para QR

  doc.setFont("helvetica", "normal");
  doc.setFontSize(cfg.font);

  type Row = {
    idx: number;
    skuLines: string[];
    nombreLines: string[];
    talla: string;
    piezasLines: string[];
    qr: string | null;
    rowH: number;
  };
  const rows: Row[] = items.map((it, idx) => {
    const piezasRaw = cfg.omitPiezas
      ? `${it.piezas.length} pieza${it.piezas.length === 1 ? "" : "s"}`
      : (it.piezas.length ? it.piezas.join(", ") : "—");
    const piezasAll = doc.splitTextToSize(piezasRaw, colW[4] - padX * 2) as string[];
    const piezasLines = piezasAll.slice(0, cfg.piezasMaxLines);
    if (piezasAll.length > cfg.piezasMaxLines && piezasLines.length) {
      const last = piezasLines[piezasLines.length - 1];
      piezasLines[piezasLines.length - 1] = last.replace(/\s*\S{0,3}$/, "") + "…";
    }
    const nombreLines = (doc.splitTextToSize(it.nombre || "—", colW[2] - padX * 2) as string[]).slice(0, 2);
    const skuLines = (doc.splitTextToSize(it.sku || "—", colW[1] - padX * 2) as string[]).slice(0, 2);
    const maxLines = Math.max(piezasLines.length, nombreLines.length, skuLines.length, 1);
    const textH = maxLines * lineH + padY * 2;
    const rowH = Math.max(minRowH, textH);
    return { idx, skuLines, nombreLines, talla: it.talla || "—", piezasLines, qr: it.qr, rowH };
  });

  const totalH = headerH + rows.reduce((a, r) => a + r.rowH, 0);
  if (!draw) return totalH;

  // Caja
  roundedBox(doc, M, y, totalW, totalH);

  // Header de tabla
  setFill(doc, NAVY);
  doc.rect(M, y, totalW, headerH, "F");
  setText(doc, [255, 255, 255]);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(7.8);
  const labels = ["#", "SKU", "DISFRAZ / PERSONAJE", "TALLA", "PIEZAS INCLUIDAS", "QR"];
  let cxAcc = M;
  labels.forEach((lb, i) => {
    doc.text(lb, cxAcc + colW[i] / 2, y + headerH - 2, { align: "center" });
    cxAcc += colW[i];
  });

  // Cell X helper
  const cellX = (k: number) => {
    let xx = M;
    for (let i = 0; i < k; i++) xx += colW[i];
    return xx;
  };

  let ry = y + headerH;
  rows.forEach((r, i) => {
    // Zebra
    if (i % 2 === 1) {
      setFill(doc, [245, 247, 251]);
      doc.rect(M, ry, totalW, r.rowH, "F");
    }
    // Separadores verticales (insets para no cruzar la curva de la caja)
    setStroke(doc, LIGHT_BORDER);
    doc.setLineWidth(0.2);
    const isFirst = i === 0;
    const isLast = i === rows.length - 1;
    const topInset = isFirst ? R * 0.5 : 0;
    const botInset = isLast ? R * 0.5 : 0;
    for (let k = 1; k < colW.length; k++) {
      const sx = cellX(k);
      doc.line(sx, ry + topInset, sx, ry + r.rowH - botInset);
    }
    // Separador horizontal interno (inset lateral para no tocar la curva)
    if (i < rows.length - 1) doc.line(M + 0.3, ry + r.rowH, M + totalW - 0.3, ry + r.rowH);

    setText(doc, TEXT);
    doc.setFontSize(cfg.font);

    // #
    doc.setFont("helvetica", "bold");
    doc.text(String(r.idx + 1), cellX(0) + colW[0] / 2, ry + r.rowH / 2 + lineH / 3, { align: "center" });

    // helper: centra verticalmente un bloque de N líneas dentro de la fila
    const blockStartY = (n: number) =>
      ry + (r.rowH - n * lineH) / 2 + lineH - 0.6;

    // SKU (bold)
    doc.setFont("helvetica", "bold");
    {
      const sy = blockStartY(r.skuLines.length);
      r.skuLines.forEach((ln, j) => doc.text(ln, cellX(1) + padX, sy + lineH * j));
    }

    // NOMBRE
    doc.setFont("helvetica", "normal");
    {
      const sy = blockStartY(r.nombreLines.length);
      r.nombreLines.forEach((ln, j) => doc.text(ln, cellX(2) + padX, sy + lineH * j));
    }

    // TALLA
    doc.setFont("helvetica", "bold");
    doc.text(r.talla, cellX(3) + colW[3] / 2, ry + r.rowH / 2 + lineH / 3, { align: "center" });

    // PIEZAS
    doc.setFont("helvetica", "normal");
    {
      const sy = blockStartY(r.piezasLines.length);
      r.piezasLines.forEach((ln, j) => doc.text(ln, cellX(4) + padX, sy + lineH * j));
    }

    // QR
    if (r.qr) {
      const qrSize = Math.min(colW[5] - 4, r.rowH - 4);
      const qx = cellX(5) + (colW[5] - qrSize) / 2;
      const qy = ry + (r.rowH - qrSize) / 2;
      try { doc.addImage(r.qr, "PNG", qx, qy, qrSize, qrSize, undefined, "FAST"); } catch { /* ignore */ }
    }

    ry += r.rowH;
  });

  return y + totalH;
}

/**
 * Construye el documento del contrato (1 o N disfraces) sin descargarlo.
 * Es la única fuente de verdad del PDF: descarga y persistencia usan esto.
 */
async function buildContratoDoc(
  rows: AlquilerForPDF[],
  extra?: { notas_traslado?: string|null }
): Promise<jsPDF | null> {
  if (!rows.length) return null;
  const pagos = await fetchPagosContrato(rows[0].numero_contrato);
  // Una sola constancia por contrato; los contratos sin autorización (todos los anteriores) no cambian.
  const constancia = rows[0].autorizacion_comercial ?? await consultarConstanciaComercial(rows[0].numero_contrato);
  rows = rows.map((r) => ({ ...r, autorizacion_comercial: constancia }));
  if (rows.length === 1) {
    const b = await baseFromAlquiler(rows[0]);
    return buildContratoDocSingle({ ...b, pagos, notas_traslado: extra?.notas_traslado ?? null });
  }
  {
    const basesRaw = await Promise.all(rows.map((r) => baseFromAlquiler(r)));
    const bases = basesRaw.map((b) => ({ ...b, pagos }));
    return buildContratoDocMulti(bases, rows.map((r) => r.disfraces?.talla ?? "—"), extra, 3);
  }
}

async function buildContratoDocMulti(
  bases: ContractData[],
  tallas: string[],
  extra: { notas_traslado?: string|null } | undefined,
  gap: number,
): Promise<jsPDF> {
  {
    const [logo, jacket, whatsapp] = await Promise.all([
      loadAsset(logoUrl),
      loadAsset(jacketUrl),
      loadAsset(whatsappUrl),
    ]);
    void jacket; // mantenido por consistencia con assets cacheados
    const qrs = await Promise.all(bases.map((b) => makeQRDataUrl(b.disfraz_id)));
    const doc = new jsPDF({ unit: "mm", format: "a4", orientation: "portrait", compress: true });
    const numero = bases[0].numero_contrato;
    const N = bases.length;

    drawHeader(doc, "CONTRATO", numero, logo, whatsapp, `${N} DISFRACES`);

    const c0 = bases[0];
    let y = 42;
    y = drawClienteBox(doc, y, c0.cliente, c0.fecha, c0.cliente.dni ?? null, gap < 3);
    y += gap;

    // Items para la tabla
    const items: TablaItem[] = bases.map((b, idx) => ({
      sku: b.sku,
      nombre: (b.nombre_disfraz || "").replace(/\s*\(Talla\s+[^)]+\)\s*$/i, ""),
      talla: tallas[idx] ?? "—",
      piezas: b.piezas,
      qr: qrs[idx],
    }));

    // Presupuesto vertical: necesitamos dejar espacio para montos+fechas+condiciones+firmas
    // (≈ 28 montos + 3 + 16 fechas + 5 + ~50 condiciones; firmas a y=268).
    const detalleAdicionalH = measureOrDrawDetalleAdicional(doc, 0, c0.detalles, false);
    const reservaInferior = 28 + 3 + 16 + 5 + 52 + 6 + (detalleAdicionalH ? detalleAdicionalH + 3 : 0);
    const tablaBudget = 297 - reservaInferior - y - 4;

    const configs: TablaConfig[] = [
      { font: 8.5, lineH: 3.8, piezasMaxLines: 3 },
      { font: 8, lineH: 3.6, piezasMaxLines: 2 },
      { font: 7.5, lineH: 3.3, piezasMaxLines: 2 },
      { font: 7.5, lineH: 3.2, piezasMaxLines: 1 },
      { font: 7, lineH: 3.0, piezasMaxLines: 1, omitPiezas: true },
    ];
    let chosen = configs[configs.length - 1];
    for (const cfg of configs) {
      const h = measureOrDrawTabla(doc, y, items, cfg, false);
      if (h <= tablaBudget) { chosen = cfg; break; }
    }
    y = measureOrDrawTabla(doc, y, items, chosen, true);
    y += gap;

    if (detalleAdicionalH) {
      y += measureOrDrawDetalleAdicional(doc, y, c0.detalles, true);
      y += gap;
    }

    y = drawMontosRow(doc, y, c0.total, c0.a_cuenta, c0.garantia_monto, c0.garantia_tipo, c0.garantia_doc, c0.medio_pago, c0.importe_original, c0.descuento);
    y = drawPagosLinea(doc, y, c0.pagos ?? []);
    y = drawSedeLinea(doc, y, c0.sede_recojo);
    y += gap;
    y = drawFechasRow(doc, y, c0.fecha_recoge, c0.fecha_devuelve);
    y += gap < 3 ? 4 : 5;

    if (extra?.notas_traslado) {
      const W = doc.internal.pageSize.getWidth();
      const M = 12;
      doc.setFont("helvetica", "bold");
      doc.setFontSize(8);
      const lines = doc.splitTextToSize(extra.notas_traslado, W - 2 * M - 4) as string[];
      const bannerH = Math.max(6, 3 + lines.length * 3.6);
      setFill(doc, [255, 243, 205]);
      doc.rect(M, y, W - 2 * M, bannerH, "F");
      setText(doc, [133, 100, 4]);
      lines.forEach((ln, i) => doc.text(ln, M + 2, y + 4 + i * 3.6));
      y += bannerH + 2;
    }

    const cabe = await drawCondicionesYFirmas(doc, y, c0.cliente.acepta_datos_personales ?? null, {
      firmaClienteDataUrl: c0.firma_cliente ?? null,
      clienteNombre: c0.cliente.nombre ?? null,
      clienteDni: c0.cliente.dni ?? null,
      firmaClienteAt: c0.firma_cliente_at ?? null,
      firmaRecibiDataUrl: c0.firma_recibi ?? null,
      recogeNombre: c0.recoge_nombre ?? null,
      recogeDocTipo: c0.recoge_doc_tipo ?? null,
      recogeDocNumero: c0.recoge_doc_numero ?? null,
      recogeRelacion: c0.recoge_relacion ?? null,
      firmaRecibiAt: c0.firma_recibi_at ?? null,
    }, { soloMedir: gap > 2, constanciaComercial: c0.autorizacion_comercial ? textoConstanciaComercial(c0.autorizacion_comercial) : null });
    if (!cabe && gap > 2) return buildContratoDocMulti(bases, tallas, extra, 2);

    aplicarSello(doc, c0);

    void numero;
    return doc;
  }
}

/**
 * PDF multi-disfraz: TODAS las prendas en UNA SOLA hoja A4.
 */
export function generarContratoPDFFromAlquileres(
  rows: AlquilerForPDF[],
  extra?: { notas_traslado?: string|null }
): void {
  if (!rows.length) return;
  void (async () => {
    const doc = await buildContratoDoc(rows, extra);
    doc?.save(`Contrato-${rows[0].numero_contrato}.pdf`);
  })();
}

async function fetchContratoRows(numeroContrato: string): Promise<AlquilerForPDF[]> {
  const { data, error } = await supabase
    .from("alquileres")
    .select("*, disfraces(sku, nombre, talla), contratos(cliente_nombre_snapshot, cliente_dni_snapshot, cliente_telefono_snapshot, cliente_direccion_snapshot, cliente_acepta_datos_snapshot)")
    .eq("numero_contrato", numeroContrato)
    .order("created_at", { ascending: true });
  if (error || !data) return [];
  return data as unknown as AlquilerForPDF[];
}

/**
 * Reimpresión por numero_contrato: obtiene todas las filas del contrato y delega.
 */
export function generarContratoPDFByNumero(
  numeroContrato: string,
  extra?: { notas_traslado?: string|null }
): void {
  if (!numeroContrato) return;
  void (async () => {
    const rows = await fetchContratoRows(numeroContrato);
    if (!rows.length) return;
    generarContratoPDFFromAlquileres(rows, extra);
  })();
}

/**
 * Genera el Blob del contrato completo (todos los disfraces del número de contrato)
 * leyendo el estado actual de la base de datos. Usado para persistir el PDF.
 */
export async function buildContratoBlobByNumero(
  numeroContrato: string,
  extra?: { notas_traslado?: string|null }
): Promise<{ blob: Blob; rows: AlquilerForPDF[] } | null> {
  if (!numeroContrato) return null;
  const rows = await fetchContratoRows(numeroContrato);
  if (!rows.length) return null;
  const doc = await buildContratoDoc(rows, extra);
  if (!doc) return null;
  return { blob: doc.output("blob"), rows };
}

/** Construye el PDF del contrato en memoria (sin descargar ni enviar). Lo usa la verificación con datos sintéticos. */
export async function construirContratoPdfBlob(c: ContractData): Promise<Blob> {
  const doc = await buildContratoDocSingle(c);
  return doc.output("blob");
}
