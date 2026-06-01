import jsPDF from "jspdf";
import { EMPRESA, CONTRATO_CLAUSULAS } from "@/lib/constants";
import logoUrl from "@/assets/julissa-logo.png";

export interface ContractData {
  numero_contrato: string;
  cliente: {
    nombre: string;
    telefono?: string | null;
    direccion?: string | null;
    dni?: string | null;
  };
  garantia_tipo?: string | null;
  garantia_doc?: string | null;
  fecha: Date;
  alquiler_de: string;
  detalles?: string | null;
  piezas?: string[] | null;
  total?: number | null;
  a_cuenta?: number | null;
  actividad?: string | null;
  fecha_recoge?: string | null;
  fecha_devuelve?: string | null;
  notas_traslado?: string | null;
}

const fmt = (d: string | Date | null | undefined) =>
  d ? new Date(d).toLocaleDateString("es-PE", { day: "2-digit", month: "2-digit", year: "numeric" }) : "—";
const money = (v: number | null | undefined) =>
  v == null ? "—" : `S/ ${Number(v).toFixed(2)}`;

// Cache logo as dataURL to avoid re-fetching
let _logoData: string | null = null;
async function getLogoDataURL(): Promise<string> {
  if (_logoData) return _logoData;
  const res = await fetch(logoUrl);
  const blob = await res.blob();
  return new Promise((resolve) => {
    const r = new FileReader();
    r.onloadend = () => { _logoData = r.result as string; resolve(_logoData!); };
    r.readAsDataURL(blob);
  });
}

// ---------- Shared header ----------
function drawHeader(doc: jsPDF, title: string, numero: string, logo: string) {
  const W = doc.internal.pageSize.getWidth();
  const M = 12;

  // Cream band
  doc.setFillColor(243, 232, 232);
  doc.rect(0, 0, W, 34, "F");

  // Logo (preserving aspect ratio, 24mm tall, transparent PNG)
  doc.addImage(logo, "PNG", M, 4, 24, 24, undefined, "FAST");

  // Centered company block
  const cx = M + 26;
  doc.setTextColor(184, 80, 66);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(17);
  doc.text("DISFRACES", cx + 38, 9);
  doc.setFontSize(11);
  doc.text(`COMERCIAL "JULISSA" S.A.C.`, cx + 38, 14.5);
  doc.setFontSize(8);
  doc.text(EMPRESA.rubro, cx + 38, 19);

  doc.setFont("helvetica", "normal");
  doc.setFontSize(7.5);
  doc.setTextColor(40, 40, 40);
  doc.text(`${EMPRESA.direccion}  •  ${EMPRESA.telefono}`, cx + 38, 23.5);
  doc.text(`${EMPRESA.web}  •  ${EMPRESA.email}`, cx + 38, 27.5);

  // Right side title
  doc.setFont("helvetica", "bold");
  doc.setFontSize(16);
  doc.setTextColor(184, 80, 66);
  doc.text(title, W - M, 9, { align: "right" });
  doc.setFontSize(13);
  doc.setTextColor(20, 20, 20);
  doc.text(`N° ${numero}`, W - M, 15, { align: "right" });

  doc.setFont("helvetica", "bold");
  doc.setFontSize(8);
  doc.setTextColor(184, 80, 66);
  doc.text("DISFRACES - VESTUARIOS", W - M, 20, { align: "right" });
  doc.text("TEATRO - CINE - TELEVISIÓN", W - M, 23.5, { align: "right" });
  doc.text("EN 24 HORAS", W - M, 27, { align: "right" });
  doc.setTextColor(20, 20, 20);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(8);
  doc.text(`R.U.C. ${EMPRESA.ruc}`, W - M, 30.5, { align: "right" });
}

function drawClausulas(doc: jsPDF, yStart: number): number {
  const W = doc.internal.pageSize.getWidth();
  const M = 12;
  let y = yStart;

  doc.setTextColor(20, 20, 20);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(8.5);
  doc.text("CONDICIONES: Sres. Clientes.", M, y);
  y += 3.5;

  doc.setFont("helvetica", "normal");
  doc.setFontSize(7);
  CONTRATO_CLAUSULAS.forEach((cl, i) => {
    const txt = doc.splitTextToSize(`${i + 1}. ${cl}`, W - 2 * M);
    doc.text(txt, M, y);
    y += txt.length * 2.9 + 1.2;
  });
  return y;
}

// ---------- CONTRATO ----------
async function generarContratoPDFAsync(c: ContractData): Promise<void> {
  const logo = await getLogoDataURL();
  const doc = new jsPDF({ unit: "mm", format: "a4", orientation: "portrait" });
  const W = doc.internal.pageSize.getWidth();
  const M = 12;

  drawHeader(doc, "CONTRATO", c.numero_contrato, logo);

  let y = 40;
  doc.setTextColor(20, 20, 20);
  doc.setFont("helvetica", "normal");
  doc.setFontSize(9);

  // GARANTIA badge
  doc.setFillColor(120, 144, 156);
  doc.rect(W - M - 60, y - 5, 60, 6, "F");
  doc.setTextColor(255, 255, 255);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(9);
  doc.text("GARANTÍA", W - M - 30, y - 1, { align: "center" });
  doc.setTextColor(20, 20, 20);
  doc.setFont("helvetica", "normal");

  const line = (label: string, value: string, x: number, width: number, yy: number) => {
    doc.setFont("helvetica", "bold");
    doc.setFontSize(9);
    doc.text(label, x, yy);
    doc.setFont("helvetica", "normal");
    const lw = doc.getTextWidth(label);
    doc.text(value, x + lw + 2, yy);
    doc.setDrawColor(150);
    doc.line(x + lw + 2, yy + 1, x + width, yy + 1);
  };

  y += 4;
  line("Nombre:", c.cliente.nombre, M, 118, y);
  line("Telf.:", c.cliente.telefono ?? "", 122, 162, y);
  line("Doc.:", c.garantia_doc ?? "", 166, W - M, y);
  y += 7;
  line("Dirección:", c.cliente.direccion ?? "", M, 130, y);
  line("Fecha:", fmt(c.fecha), 134, 170, y);
  line("S/", "", 174, W - M, y);
  y += 7;
  line("Alquiler de:", c.alquiler_de, M, W - M, y);
  y += 7;

  // Detalles + piezas
  doc.setFont("helvetica", "bold");
  doc.text("Detalles:", M, y);
  doc.setFont("helvetica", "normal");
  const piezasTxt = c.piezas && c.piezas.length
    ? `Piezas/Accesorios: ${c.piezas.join(", ")}`
    : "";
  const combined = [c.detalles ?? "", piezasTxt].filter(Boolean).join(" — ");
  const detalles = doc.splitTextToSize(combined, W - M - 24);
  doc.text(detalles, M + 22, y);
  y += Math.max(7, detalles.length * 4.5);

  // 4 lined rows for handwriting
  for (let i = 0; i < 4; i++) {
    doc.setDrawColor(180);
    doc.line(M, y, W - M, y);
    y += 5.5;
  }

  // Totales + Actividad
  y += 2;
  line("TOTAL S/", money(c.total).replace("S/ ", ""), M, 90, y);
  line("ACTIVIDAD:", c.actividad ?? "", 100, W - M, y);
  y += 7;
  line("A CUENTA S/", money(c.a_cuenta).replace("S/ ", ""), M, 90, y);
  line("RECOGE:", fmt(c.fecha_recoge), 100, W - M, y);
  y += 7;
  const resta = (c.total ?? 0) - (c.a_cuenta ?? 0);
  line("RESTA S/", money(resta).replace("S/ ", ""), M, 90, y);
  line("DEVUELVE:", fmt(c.fecha_devuelve), 100, W - M, y);
  y += 9;

  if (c.notas_traslado) {
    doc.setFillColor(255, 243, 205);
    doc.rect(M, y, W - 2 * M, 7, "F");
    doc.setFont("helvetica", "bold");
    doc.setFontSize(8.5);
    doc.setTextColor(133, 100, 4);
    doc.text(c.notas_traslado, M + 2, y + 4.8);
    doc.setTextColor(20, 20, 20);
    y += 10;
  }

  // Cláusulas
  y = drawClausulas(doc, y);

  // Firmas
  y = Math.max(y + 6, 273);
  doc.setDrawColor(80);
  doc.line(M + 10, y, M + 80, y);
  doc.line(W - M - 80, y, W - M - 10, y);
  y += 4.5;
  doc.setFont("helvetica", "bold");
  doc.setFontSize(9);
  doc.text("Aceptado", M + 45, y, { align: "center" });
  doc.text("Recibí Conforme", W - M - 45, y, { align: "center" });

  doc.save(`Contrato-${c.numero_contrato}.pdf`);
}

export function generarContratoPDF(c: ContractData): void {
  void generarContratoPDFAsync(c);
}

// ---------- PROFORMA ----------
export interface ProformaData {
  numero_contrato: string;
  cliente: {
    nombre: string;
    telefono?: string | null;
    direccion?: string | null;
    dni?: string | null;
  };
  garantia_tipo?: string | null;
  garantia_doc?: string | null;
  fecha: Date;
  alquiler_de: string;
  detalles?: string | null;
  piezas?: string[] | null;
  total?: number | null;
  a_cuenta?: number | null;
  actividad?: string | null;
  fecha_recoge?: string | null;
  fecha_devuelve?: string | null;
  almacen_origen?: string | null;
  almacen_destino?: string | null;
  fecha_limite_traslado?: string | null;
}

async function generarProformaPDFAsync(p: ProformaData): Promise<void> {
  const logo = await getLogoDataURL();
  const doc = new jsPDF({ unit: "mm", format: "a4", orientation: "portrait" });
  const W = doc.internal.pageSize.getWidth();
  const M = 12;

  drawHeader(doc, "PROFORMA", p.numero_contrato, logo);

  let y = 40;

  // "NO ES CONTRATO" banner
  doc.setFillColor(255, 230, 100);
  doc.rect(M, y, W - 2 * M, 7, "F");
  doc.setTextColor(120, 80, 0);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(9.5);
  doc.text("DOCUMENTO INTERNO DE RESERVA — NO ES CONTRATO DE ALQUILER", W / 2, y + 5, { align: "center" });
  doc.setTextColor(20, 20, 20);
  y += 12;

  const block = (title: string) => {
    doc.setFillColor(232, 232, 209);
    doc.rect(M, y, W - 2 * M, 5.5, "F");
    doc.setFont("helvetica", "bold");
    doc.setFontSize(8.5);
    doc.setTextColor(60, 60, 60);
    doc.text(title, M + 2, y + 4);
    doc.setTextColor(20, 20, 20);
    y += 8;
  };

  const row = (label: string, value: string) => {
    doc.setFont("helvetica", "bold");
    doc.setFontSize(8.5);
    doc.text(label, M + 2, y);
    doc.setFont("helvetica", "normal");
    const txt = doc.splitTextToSize(value || "—", W - 2 * M - 45);
    doc.text(txt, M + 42, y);
    y += Math.max(5, txt.length * 4.2);
  };

  block("CLIENTE");
  row("Nombre:", p.cliente.nombre);
  row("Teléfono:", p.cliente.telefono ?? "—");
  row("Dirección:", p.cliente.direccion ?? "—");
  row("Garantía:", `${(p.garantia_tipo ?? "").toUpperCase()} ${p.garantia_doc ?? ""}`.trim());
  y += 1;

  block("DISFRAZ RESERVADO");
  row("Detalle:", p.alquiler_de);
  if (p.detalles) row("Notas:", p.detalles);
  if (p.piezas && p.piezas.length) row("Piezas:", p.piezas.join(", "));
  y += 1;

  block("FECHAS Y TRASLADO INTERNO");
  row("Recoge:", fmt(p.fecha_recoge));
  row("Devuelve:", fmt(p.fecha_devuelve));
  if (p.almacen_origen || p.almacen_destino) {
    row("Origen:", p.almacen_origen ?? "—");
    row("Destino:", p.almacen_destino ?? "—");
  }
  if (p.fecha_limite_traslado) row("Fecha límite traslado:", fmt(p.fecha_limite_traslado));
  if (p.actividad) row("Actividad:", p.actividad);
  y += 1;

  block("MONTOS");
  const total = Number(p.total ?? 0);
  const aCuenta = Number(p.a_cuenta ?? 0);
  row("Total:", money(total));
  row("A cuenta:", money(aCuenta));
  row("Resta:", money(total - aCuenta));
  y += 4;

  // Cláusulas también en proforma (es auditable)
  y = drawClausulas(doc, y);

  // Aviso
  y += 3;
  doc.setFillColor(245, 245, 235);
  doc.rect(M, y, W - 2 * M, 14, "F");
  doc.setFont("helvetica", "bold");
  doc.setFontSize(8.5);
  doc.setTextColor(60, 60, 60);
  doc.text("IMPORTANTE", M + 2, y + 4);
  doc.setFont("helvetica", "normal");
  doc.setFontSize(7.5);
  const aviso = doc.splitTextToSize(
    "Este documento confirma la reserva del disfraz mientras se realiza el traslado interno al almacén de entrega. El CONTRATO DEFINITIVO se firma al momento de entregar el disfraz al cliente.",
    W - 2 * M - 4
  );
  doc.text(aviso, M + 2, y + 8);
  y += 18;

  doc.setDrawColor(80);
  doc.line(M + 10, y + 8, M + 80, y + 8);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(9);
  doc.text("Atendido por", M + 45, y + 12, { align: "center" });

  doc.save(`Proforma-${p.numero_contrato}.pdf`);
}

export function generarProformaPDF(p: ProformaData): void {
  void generarProformaPDFAsync(p);
}

// ---------- Helpers desde registro de alquiler ----------
export interface AlquilerForPDF {
  numero_contrato: string;
  fecha_recoge?: string | null;
  fecha_devuelve?: string | null;
  total?: number | null;
  a_cuenta?: number | null;
  garantia_tipo?: string | null;
  garantia_doc?: string | null;
  actividad?: string | null;
  detalles?: string | null;
  created_at?: string;
  disfraces?: { sku: string; nombre: string; talla?: string | null; piezas?: string[] | null } | null;
  clientes?: { nombre: string; dni?: string | null; telefono?: string | null; direccion?: string | null } | null;
}

function alquilerToBase(a: AlquilerForPDF) {
  const tallaSuffix = a.disfraces?.talla ? ` (Talla ${a.disfraces.talla})` : "";
  return {
    numero_contrato: a.numero_contrato,
    cliente: {
      nombre: a.clientes?.nombre ?? "—",
      telefono: a.clientes?.telefono ?? null,
      direccion: a.clientes?.direccion ?? null,
      dni: a.clientes?.dni ?? null,
    },
    garantia_tipo: a.garantia_tipo ?? null,
    garantia_doc: a.garantia_doc ?? null,
    fecha: a.created_at ? new Date(a.created_at) : new Date(),
    alquiler_de: a.disfraces ? `${a.disfraces.sku} — ${a.disfraces.nombre}${tallaSuffix}` : "—",
    detalles: a.detalles ?? null,
    piezas: a.disfraces?.piezas ?? null,
    total: a.total ?? null,
    a_cuenta: a.a_cuenta ?? null,
    actividad: a.actividad ?? null,
    fecha_recoge: a.fecha_recoge ?? null,
    fecha_devuelve: a.fecha_devuelve ?? null,
  };
}

export function generarContratoPDFFromAlquiler(
  a: AlquilerForPDF,
  extra?: { notas_traslado?: string | null }
): void {
  generarContratoPDF({ ...alquilerToBase(a), notas_traslado: extra?.notas_traslado ?? null });
}

export function generarProformaPDFFromAlquiler(
  a: AlquilerForPDF,
  extra?: { almacen_origen?: string | null; almacen_destino?: string | null; fecha_limite_traslado?: string | null }
): void {
  generarProformaPDF({
    ...alquilerToBase(a),
    almacen_origen: extra?.almacen_origen ?? null,
    almacen_destino: extra?.almacen_destino ?? null,
    fecha_limite_traslado: extra?.fecha_limite_traslado ?? null,
  });
}
