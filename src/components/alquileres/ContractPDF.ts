import jsPDF from "jspdf";
import { EMPRESA } from "@/lib/constants";
import { supabase } from "@/integrations/supabase/client";
import logoUrl from "@/assets/julissa-logo.png";
import jacketUrl from "@/assets/disfraz-icon.png";

// ============ Color palette (preview v3) ============
const NAVY: [number, number, number] = [31, 58, 102];      // #1F3A66
const RED: [number, number, number] = [197, 37, 44];        // #C5252C
const SOFT: [number, number, number] = [120, 120, 140];     // labels
const TEXT: [number, number, number] = [25, 25, 35];
const LIGHT_BORDER: [number, number, number] = [200, 205, 220];

// ============ Short clauses (preview v3) ============
const CLAUSULAS = [
  "El alquiler es por el periodo y fecha indicada. La prórroga está sujeta a disponibilidad y a cargos adicionales.",
  "El cliente se compromete a devolver el disfraz completo, limpio y en las mismas condiciones en que fue entregado.",
  "En caso de pérdida, robo o daño total/parcial de las piezas, el cliente asumirá el costo de reposición o reparación.",
  "La garantía será devuelta al momento de la revisión y conformidad del disfraz y accesorios al ser entregados.",
  "La empresa no se responsabiliza por accidentes, mal uso o deterioro ocasionado durante el evento.",
];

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

// ============ Helpers ============
const fmt = (d: string | Date | null | undefined) =>
  d ? new Date(d).toLocaleDateString("es-PE", { day: "2-digit", month: "2-digit", year: "numeric" }) : "—";
const money = (v: number | null | undefined) =>
  v == null || isNaN(Number(v)) ? "____________" : `S/. ${Number(v).toFixed(2)}`;

function setFill(doc: jsPDF, c: [number, number, number]) { doc.setFillColor(c[0], c[1], c[2]); }
function setStroke(doc: jsPDF, c: [number, number, number]) { doc.setDrawColor(c[0], c[1], c[2]); }
function setText(doc: jsPDF, c: [number, number, number]) { doc.setTextColor(c[0], c[1], c[2]); }

// ============ Header (cinta superior) ============
function drawHeader(doc: jsPDF, title: string, numero: string, logo: string) {
  const W = doc.internal.pageSize.getWidth();
  const M = 12;

  // Top border line (navy)
  setFill(doc, NAVY);
  doc.rect(0, 0, W, 1.2, "F");

  // Logo
  doc.addImage(logo, "PNG", M, 4, 26, 26, undefined, "FAST");

  // Center-left: company name (navy bold)
  setText(doc, NAVY);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(13);
  doc.text("DISFRACES COMERCIAL", M + 30, 10);
  doc.text("JULISSA S.A.C.", M + 30, 15.5);
  doc.setFontSize(8.5);
  doc.text("MUÑECOS PUBLICITARIOS", M + 30, 20);

  // Contact lines with mini-icons (small filled circles as marker)
  setText(doc, TEXT);
  doc.setFont("helvetica", "normal");
  doc.setFontSize(7.5);
  setFill(doc, RED);
  doc.circle(M + 31.2, 24.5 - 0.6, 0.8, "F");
  doc.text(`${EMPRESA.direccion} • ${EMPRESA.telefono}`, M + 33.5, 24.5);
  doc.circle(M + 31.2, 28 - 0.6, 0.8, "F");
  doc.text(EMPRESA.web, M + 33.5, 28);
  doc.circle(M + 31.2, 31.5 - 0.6, 0.8, "F");
  doc.text(EMPRESA.email, M + 33.5, 31.5);

  // Center column: CONTRATO / PROFORMA + N°
  const centerX = W / 2 + 8;
  setText(doc, NAVY);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(22);
  doc.text(title, centerX, 14, { align: "center" });
  doc.setFontSize(11);
  doc.text("N°", centerX - 14, 24);
  setText(doc, RED);
  doc.setFontSize(15);
  doc.text(numero, centerX + 6, 24.5);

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

function drawClienteBox(doc: jsPDF, y: number, c: { nombre: string; telefono?: string|null; direccion?: string|null }, fecha: Date, dni: string | null) {
  const W = doc.internal.pageSize.getWidth();
  const M = 12;
  const H = 36;
  roundedBox(doc, M, y, W - 2 * M, H);

  // GARANTÍA tab (navy, top-right)
  setFill(doc, NAVY);
  doc.rect(W - M - 56, y - 4, 56, 6, "F");
  // triangle accent
  doc.triangle(W - M - 56, y - 4, W - M - 60, y - 4, W - M - 56, y + 2, "F");
  setText(doc, [255, 255, 255]);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(9);
  doc.text("GARANTÍA", W - M - 28, y, { align: "center" });

  setText(doc, NAVY);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(9.5);

  const labelX = M + 4;
  let yy = y + 7;

  const labelValue = (label: string, value: string, lx: number, vx: number, vw: number, yy: number) => {
    setText(doc, NAVY);
    doc.setFont("helvetica", "bold");
    doc.setFontSize(9.5);
    doc.text(label, lx, yy);
    setText(doc, TEXT);
    doc.setFont("helvetica", "normal");
    doc.setFontSize(9);
    const txt = doc.splitTextToSize(value || "", vw);
    doc.text(txt, vx, yy);
    setStroke(doc, LIGHT_BORDER);
    doc.setLineDashPattern([0.4, 0.6], 0);
    doc.line(vx, yy + 1, vx + vw, yy + 1);
    doc.setLineDashPattern([], 0);
  };

  // Row 1: Nombre + Telf
  labelValue("Nombre:", c.nombre ?? "", labelX, labelX + 18, 100, yy);
  labelValue("Telf.:", c.telefono ?? "", W - M - 60, W - M - 50, 46, yy);
  yy += 7;
  // Row 2: Doc.
  labelValue("Doc.:", dni ?? "", labelX, labelX + 12, 140, yy);
  yy += 7;
  // Row 3: Dirección
  labelValue("Dirección:", c.direccion ?? "", labelX, labelX + 21, 160, yy);
  yy += 7;
  // Row 4: Fecha + S/.
  labelValue("Fecha:", fmt(fecha), labelX, labelX + 14, 60, yy);
  setText(doc, NAVY);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(10);
  doc.text("S/.", W - M - 60, yy);
  setStroke(doc, NAVY);
  doc.setLineWidth(0.4);
  doc.roundedRect(W - M - 50, yy - 4.5, 38, 6.5, 1, 1, "S");

  return y + H;
}

function drawAlquilerDeBox(doc: jsPDF, y: number, sku: string, nombre: string) {
  const W = doc.internal.pageSize.getWidth();
  const M = 12;
  const H = 18;
  roundedBox(doc, M, y, W - 2 * M, H);

  setText(doc, RED);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(9.5);
  doc.text("ALQUILER DE:", M + 3, y + 5);

  setText(doc, NAVY);
  doc.setFontSize(9);
  doc.text("DISFRAZ:", M + 3, y + 13);
  setText(doc, TEXT);
  doc.setFont("helvetica", "normal");
  doc.text(sku, M + 22, y + 13);
  setStroke(doc, LIGHT_BORDER);
  doc.setLineDashPattern([0.4, 0.6], 0);
  doc.line(M + 22, y + 14, M + 70, y + 14);
  doc.setLineDashPattern([], 0);

  setText(doc, NAVY);
  doc.setFont("helvetica", "bold");
  doc.text("Nombre del disfraz / personaje:", M + 78, y + 13);
  setText(doc, TEXT);
  doc.setFont("helvetica", "normal");
  doc.text(nombre, M + 130, y + 13);
  setStroke(doc, LIGHT_BORDER);
  doc.setLineDashPattern([0.4, 0.6], 0);
  doc.line(M + 130, y + 14, W - M - 3, y + 14);
  doc.setLineDashPattern([], 0);

  return y + H;
}

function drawDetallesBox(doc: jsPDF, y: number, piezas: string[], jacket: string) {
  const W = doc.internal.pageSize.getWidth();
  const M = 12;
  const linesNeeded = Math.max(piezas.length, 5);
  const H = Math.max(40, 14 + linesNeeded * 4.5);
  roundedBox(doc, M, y, W - 2 * M, H);

  setText(doc, RED);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(9.5);
  doc.text("DETALLES:", M + 3, y + 5);

  // Jacket icon
  doc.addImage(jacket, "PNG", M + 6, y + 8, 26, 26, undefined, "FAST");

  // Bullets
  setText(doc, NAVY);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(9);
  doc.text("Incluye las siguientes piezas y accesorios:", M + 38, y + 11);

  setText(doc, TEXT);
  doc.setFont("helvetica", "normal");
  doc.setFontSize(9);

  if (piezas.length === 0) {
    doc.setFont("helvetica", "italic");
    setText(doc, SOFT);
    doc.text("Sin piezas registradas para este disfraz.", M + 42, y + 18);
  } else {
    piezas.forEach((p, i) => {
      const yy = y + 17 + i * 4.5;
      setFill(doc, NAVY);
      doc.circle(M + 42, yy - 1.2, 0.9, "F");
      setText(doc, TEXT);
      doc.text(p, M + 46, yy);
    });
  }

  return y + H;
}

function drawMontosRow(doc: jsPDF, y: number, total: number|null|undefined, aCuenta: number|null|undefined, garantia: number|null|undefined) {
  const W = doc.internal.pageSize.getWidth();
  const M = 12;
  const H = 18;
  const totalW = W - 2 * M;
  const colW = totalW / 4;
  roundedBox(doc, M, y, totalW, H);

  // Vertical separators
  setStroke(doc, LIGHT_BORDER);
  doc.setLineWidth(0.3);
  for (let i = 1; i < 4; i++) doc.line(M + colW * i, y + 1, M + colW * i, y + H - 1);

  const cols = [
    { label: "TOTAL", value: money(total) },
    { label: "A CUENTA", value: money(aCuenta) },
    { label: "RESTA", value: money((total ?? 0) - (aCuenta ?? 0)) },
    { label: "SALDO", sublabel: "(Garantía)", value: money(garantia) },
  ];

  cols.forEach((c, i) => {
    const cx = M + colW * i + colW / 2;
    setText(doc, NAVY);
    doc.setFont("helvetica", "bold");
    doc.setFontSize(9);
    if (c.sublabel) {
      doc.text(c.label, cx - 6, y + 6, { align: "center" });
      setText(doc, SOFT);
      doc.setFontSize(7);
      doc.setFont("helvetica", "normal");
      doc.text(c.sublabel, cx + 6, y + 6, { align: "center" });
    } else {
      doc.text(c.label, cx, y + 6, { align: "center" });
    }
    setText(doc, RED);
    doc.setFont("helvetica", "bold");
    doc.setFontSize(11);
    doc.text(c.value, cx, y + 14, { align: "center" });
  });

  return y + H;
}

function drawFechasRow(doc: jsPDF, y: number, actividad: string|null|undefined, recoge: string|null|undefined, devuelve: string|null|undefined) {
  const W = doc.internal.pageSize.getWidth();
  const M = 12;
  const H = 16;
  const totalW = W - 2 * M;
  const colW = totalW / 3;
  roundedBox(doc, M, y, totalW, H);

  setStroke(doc, LIGHT_BORDER);
  doc.setLineWidth(0.3);
  for (let i = 1; i < 3; i++) doc.line(M + colW * i, y + 1, M + colW * i, y + H - 1);

  const cols = [
    { label: "ACTIVIDAD / EVENTO:", value: actividad ?? "" },
    { label: "RECOGE", sub: "(Fecha y Hora):", value: fmt(recoge) },
    { label: "DEVUELVE", sub: "(Fecha y Hora):", value: fmt(devuelve) },
  ];
  cols.forEach((c, i) => {
    const x = M + colW * i + 3;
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
    doc.text(c.value, x, y + 12);
    setStroke(doc, LIGHT_BORDER);
    doc.setLineDashPattern([0.4, 0.6], 0);
    doc.line(x, y + 13, x + colW - 6, y + 13);
    doc.setLineDashPattern([], 0);
  });

  return y + H;
}

function drawCondiciones(doc: jsPDF, y: number) {
  const W = doc.internal.pageSize.getWidth();
  const M = 12;

  setText(doc, RED);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(9.5);
  doc.text("CONDICIONES:", M, y);
  y += 4;

  setText(doc, NAVY);
  doc.setFont("helvetica", "normal");
  doc.setFontSize(8);
  CLAUSULAS.forEach((cl, i) => {
    const num = `${i + 1}.`;
    doc.setFont("helvetica", "bold");
    doc.text(num, M + 2, y + i * 4.6);
    doc.setFont("helvetica", "normal");
    const txt = doc.splitTextToSize(cl, W - 2 * M - 10);
    doc.text(txt, M + 9, y + i * 4.6);
  });
  return y + CLAUSULAS.length * 4.6 + 2;
}

function drawFirmas(doc: jsPDF, y: number) {
  const W = doc.internal.pageSize.getWidth();
  const M = 12;
  const leftCx = M + 50;
  const rightCx = W - M - 50;

  setStroke(doc, TEXT);
  doc.setLineWidth(0.4);
  doc.line(leftCx - 35, y, leftCx + 35, y);
  doc.line(rightCx - 35, y, rightCx + 35, y);

  setText(doc, NAVY);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(9.5);
  doc.text("Aceptado", leftCx, y + 5, { align: "center" });
  doc.text("Recibí Conforme", rightCx, y + 5, { align: "center" });

  setText(doc, TEXT);
  doc.setFont("helvetica", "normal");
  doc.setFontSize(8.5);
  doc.text("DNI: ", leftCx - 35, y + 11);
  doc.text("DNI: ", rightCx - 35, y + 11);
  setStroke(doc, LIGHT_BORDER);
  doc.setLineDashPattern([0.4, 0.6], 0);
  doc.line(leftCx - 25, y + 12, leftCx + 35, y + 12);
  doc.line(rightCx - 25, y + 12, rightCx + 35, y + 12);
  doc.setLineDashPattern([], 0);

  // Footer
  setText(doc, RED);
  doc.setFont("helvetica", "italic");
  doc.setFontSize(10.5);
  doc.text("¡Gracias por su preferencia!", W / 2, y + 22, { align: "center" });
}

// ============ Payload types ============
export interface ContractData {
  numero_contrato: string;
  cliente: { nombre: string; telefono?: string|null; direccion?: string|null; dni?: string|null };
  garantia_tipo?: string|null;
  garantia_doc?: string|null;
  garantia_monto?: number|null;
  fecha: Date;
  sku: string;
  nombre_disfraz: string;
  piezas: string[];
  total?: number|null;
  a_cuenta?: number|null;
  actividad?: string|null;
  fecha_recoge?: string|null;
  fecha_devuelve?: string|null;
  notas_traslado?: string|null;
}

export interface ProformaData extends ContractData {
  almacen_origen?: string|null;
  almacen_destino?: string|null;
  fecha_limite_traslado?: string|null;
}

// ============ CONTRATO ============
async function generarContratoPDFAsync(c: ContractData): Promise<void> {
  const [logo, jacket] = await Promise.all([loadAsset(logoUrl), loadAsset(jacketUrl)]);
  const doc = new jsPDF({ unit: "mm", format: "a4", orientation: "portrait" });

  drawHeader(doc, "CONTRATO", c.numero_contrato, logo);

  let y = 42;
  y = drawClienteBox(doc, y, c.cliente, c.fecha, c.cliente.dni ?? c.garantia_doc ?? null);
  y += 3;
  y = drawAlquilerDeBox(doc, y, c.sku, c.nombre_disfraz);
  y += 3;
  y = drawDetallesBox(doc, y, c.piezas, jacket);
  y += 3;
  y = drawMontosRow(doc, y, c.total, c.a_cuenta, c.garantia_monto);
  y += 3;
  y = drawFechasRow(doc, y, c.actividad, c.fecha_recoge, c.fecha_devuelve);
  y += 5;

  if (c.notas_traslado) {
    const W = doc.internal.pageSize.getWidth();
    const M = 12;
    setFill(doc, [255, 243, 205]);
    doc.rect(M, y, W - 2 * M, 6, "F");
    setText(doc, [133, 100, 4]);
    doc.setFont("helvetica", "bold");
    doc.setFontSize(8);
    doc.text(c.notas_traslado, M + 2, y + 4);
    y += 8;
  }

  y = drawCondiciones(doc, y);
  drawFirmas(doc, Math.max(y + 8, 268));

  doc.save(`Contrato-${c.numero_contrato}.pdf`);
}

export function generarContratoPDF(c: ContractData): void {
  void generarContratoPDFAsync(c);
}

// ============ PROFORMA ============
async function generarProformaPDFAsync(p: ProformaData): Promise<void> {
  const [logo, jacket] = await Promise.all([loadAsset(logoUrl), loadAsset(jacketUrl)]);
  const doc = new jsPDF({ unit: "mm", format: "a4", orientation: "portrait" });

  drawHeader(doc, "PROFORMA", p.numero_contrato, logo);

  let y = 38;
  // Banner amarillo "NO ES CONTRATO"
  const W = doc.internal.pageSize.getWidth();
  const M = 12;
  setFill(doc, [255, 230, 100]);
  doc.rect(M, y, W - 2 * M, 6, "F");
  setText(doc, [120, 80, 0]);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(9);
  doc.text("DOCUMENTO INTERNO DE RESERVA — NO ES CONTRATO DE ALQUILER", W / 2, y + 4.2, { align: "center" });
  y += 9;

  y = drawClienteBox(doc, y, p.cliente, p.fecha, p.cliente.dni ?? p.garantia_doc ?? null);
  y += 3;
  y = drawAlquilerDeBox(doc, y, p.sku, p.nombre_disfraz);
  y += 3;
  y = drawDetallesBox(doc, y, p.piezas, jacket);
  y += 3;
  y = drawMontosRow(doc, y, p.total, p.a_cuenta, p.garantia_monto);
  y += 3;
  y = drawFechasRow(doc, y, p.actividad, p.fecha_recoge, p.fecha_devuelve);
  y += 4;

  // Traslado info
  if (p.almacen_origen || p.almacen_destino || p.fecha_limite_traslado) {
    setText(doc, NAVY);
    doc.setFont("helvetica", "bold");
    doc.setFontSize(8.5);
    doc.text(
      `Traslado: ${p.almacen_origen ?? "—"} → ${p.almacen_destino ?? "—"}${p.fecha_limite_traslado ? `  ·  Límite: ${fmt(p.fecha_limite_traslado)}` : ""}`,
      M, y
    );
    y += 5;
  }

  y = drawCondiciones(doc, y);
  drawFirmas(doc, Math.max(y + 8, 268));

  doc.save(`Proforma-${p.numero_contrato}.pdf`);
}

export function generarProformaPDF(p: ProformaData): void {
  void generarProformaPDFAsync(p);
}

// ============ Helpers desde alquiler (con fetch de piezas) ============
export interface AlquilerForPDF {
  numero_contrato: string;
  disfraz_id: string;
  fecha_recoge?: string|null;
  fecha_devuelve?: string|null;
  total?: number|null;
  a_cuenta?: number|null;
  garantia?: number|null;
  garantia_tipo?: string|null;
  garantia_doc?: string|null;
  actividad?: string|null;
  detalles?: string|null;
  created_at?: string;
  disfraces?: { sku: string; nombre: string; talla?: string|null } | null;
  clientes?: { nombre: string; dni?: string|null; telefono?: string|null; direccion?: string|null } | null;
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
      nombre: a.clientes?.nombre ?? "—",
      telefono: a.clientes?.telefono ?? null,
      direccion: a.clientes?.direccion ?? null,
      dni: a.clientes?.dni ?? null,
    },
    garantia_tipo: a.garantia_tipo ?? null,
    garantia_doc: a.garantia_doc ?? null,
    garantia_monto: a.garantia ?? null,
    fecha: a.created_at ? new Date(a.created_at) : new Date(),
    sku: a.disfraces?.sku ?? "—",
    nombre_disfraz: a.disfraces ? `${a.disfraces.nombre}${talla}` : "—",
    piezas,
    total: a.total ?? null,
    a_cuenta: a.a_cuenta ?? null,
    actividad: a.actividad ?? null,
    fecha_recoge: a.fecha_recoge ?? null,
    fecha_devuelve: a.fecha_devuelve ?? null,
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

export function generarProformaPDFFromAlquiler(
  a: AlquilerForPDF,
  extra?: { almacen_origen?: string|null; almacen_destino?: string|null; fecha_limite_traslado?: string|null }
): void {
  void (async () => {
    const base = await baseFromAlquiler(a);
    await generarProformaPDFAsync({
      ...base,
      almacen_origen: extra?.almacen_origen ?? null,
      almacen_destino: extra?.almacen_destino ?? null,
      fecha_limite_traslado: extra?.fecha_limite_traslado ?? null,
    });
  })();
}
