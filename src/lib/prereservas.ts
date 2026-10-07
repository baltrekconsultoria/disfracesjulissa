// Lógica PURA de la bandeja de prereservas Kommo (F2.2).
// Es la ÚNICA fuente de verdad para faltantes/estado efectivo: refleja
// exactamente las precondiciones de public.convert_kommo_prereserva.
// Sin React, sin Supabase: 100% testeable.

import { docValido, telefonoValido } from "@/lib/cliente";

export type PrereservaEstado =
  | "pendiente"
  | "completa"
  | "requiere_revision"
  | "convertida"
  | "error";

export const PRERESERVA_ESTADOS: { value: PrereservaEstado; label: string }[] = [
  { value: "pendiente", label: "Pendiente" },
  { value: "requiere_revision", label: "Requiere revisión" },
  { value: "completa", label: "Completa" },
  { value: "error", label: "Error" },
  { value: "convertida", label: "Convertida" },
];

export function labelEstado(e: string): string {
  return PRERESERVA_ESTADOS.find((x) => x.value === e)?.label ?? e;
}

export interface Prereserva {
  id: string;
  kommo_lead_id: number;
  kommo_contact_id: number | null;
  pipeline_id: number | null;
  status_id: number | null;
  kommo_last_modified: number | null;
  nombre: string | null;
  dni: string | null;
  telefono: string | null;
  direccion: string | null;
  fecha_recoge: string | null;
  fecha_devuelve: string | null;
  sku_texto: string | null;
  texto_disfraz_solicitado: string | null;
  total: number | null;
  a_cuenta: number | null;
  medio_pago: string | null;
  canal_origen: string | null;
  cliente_id: string | null;
  cliente_match_origen: string | null;
  estado: PrereservaEstado;
  faltantes: string[];
  ultimo_error: string | null;
  alquiler_numero_contrato: string | null;
  revisado_por: string | null;
  revisado_at: string | null;
  created_at: string;
  updated_at: string;
}

/** Campos que el operador puede corregir desde la bandeja. */
export interface PrereservaEditable {
  nombre: string | null;
  dni: string | null;
  telefono: string | null;
  direccion: string | null;
  fecha_recoge: string | null;
  fecha_devuelve: string | null;
  sku_texto: string | null;
  texto_disfraz_solicitado: string | null;
  total: number | null;
  a_cuenta: number | null;
  medio_pago: string | null;
  canal_origen: string | null;
}

export const CAMPOS_EDITABLES: (keyof PrereservaEditable)[] = [
  "nombre",
  "dni",
  "telefono",
  "direccion",
  "fecha_recoge",
  "fecha_devuelve",
  "sku_texto",
  "texto_disfraz_solicitado",
  "total",
  "a_cuenta",
  "medio_pago",
  "canal_origen",
];

/** Nunca editables desde la UI: son identidad del lead en Kommo. */
export const CAMPOS_BLOQUEADOS = ["kommo_lead_id", "kommo_contact_id", "kommo_last_modified"] as const;

export function esCampoEditable(campo: string): campo is keyof PrereservaEditable {
  return (CAMPOS_EDITABLES as string[]).includes(campo);
}

const vacio = (v: unknown) => v == null || String(v).trim() === "";

export interface Faltante {
  campo: string;
  label: string;
}

/**
 * Faltantes objetivos para convertir. Espejo EXACTO de las precondiciones de la
 * RPC: lead, nombre, DNI, teléfono, dirección, SKU, fecha_recoge, fecha_devuelve
 * y orden de fechas. La UI nunca debe declarar "completa" algo que la RPC
 * rechazaría después.
 */
export function faltantesPrereserva(p: Partial<Prereserva> | null | undefined): Faltante[] {
  const out: Faltante[] = [];
  if (!p) return [{ campo: "prereserva", label: "Prereserva no encontrada" }];
  if (p.kommo_lead_id == null) out.push({ campo: "kommo_lead_id", label: "Lead de Kommo" });
  if (vacio(p.nombre)) out.push({ campo: "nombre", label: "Nombre del cliente" });
  if (!docValido(p.dni)) out.push({ campo: "dni", label: "Documento válido (DNI / CE / RUC)" });
  if (!telefonoValido(p.telefono)) out.push({ campo: "telefono", label: "Teléfono" });
  if (vacio(p.direccion)) out.push({ campo: "direccion", label: "Dirección" });
  if (vacio(p.sku_texto)) out.push({ campo: "sku_texto", label: "Disfraz por resolver (SKU)" });
  if (vacio(p.fecha_recoge)) out.push({ campo: "fecha_recoge", label: "Fecha de recojo" });
  if (vacio(p.fecha_devuelve)) out.push({ campo: "fecha_devuelve", label: "Fecha de devolución" });
  if (!vacio(p.fecha_recoge) && !vacio(p.fecha_devuelve)) {
    const r = Date.parse(String(p.fecha_recoge));
    const d = Date.parse(String(p.fecha_devuelve));
    if (Number.isFinite(r) && Number.isFinite(d) && d <= r) {
      out.push({ campo: "fecha_devuelve", label: "La devolución debe ser posterior al recojo" });
    }
  }
  return out;
}

/** Estado real calculado ahora mismo, independiente del guardado en la BD. */
export function estadoEfectivo(p: Partial<Prereserva> | null | undefined): PrereservaEstado {
  if (!p) return "requiere_revision";
  if (p.estado === "convertida") return "convertida";
  if (faltantesPrereserva(p).length > 0) return "requiere_revision";
  if (p.estado === "error") return "error";
  return "completa";
}

/** true si el estado almacenado ya no coincide con la validación actual. */
export function hayDiscrepanciaEstado(p: Partial<Prereserva> | null | undefined): boolean {
  if (!p || p.estado === "convertida") return false;
  return estadoEfectivo(p) !== p.estado;
}

/** Sólo se puede convertir con permiso de escritura, sin faltantes y sin haberse convertido. */
export function puedeConvertir(
  p: Partial<Prereserva> | null | undefined,
  canWrite: boolean,
): boolean {
  if (!p || !canWrite) return false;
  if (p.estado === "convertida") return false;
  return faltantesPrereserva(p).length === 0;
}

/** Ya convertida: la UI no debe permitir reconvertir. */
export function yaConvertida(p: Partial<Prereserva> | null | undefined): boolean {
  return p?.estado === "convertida";
}

/** true cuando llegó texto libre y todavía no hay SKU asignado. */
export function disfrazPorResolver(p: Partial<Prereserva> | null | undefined): boolean {
  return !!p && vacio(p.sku_texto);
}

export const ETIQUETA_POR_RESOLVER = "Disfraz por resolver";

/** SKUs ya asignados a la prereserva (split igual que la RPC). */
export function skusDePrereserva(sku_texto: string | null | undefined): string[] {
  if (vacio(sku_texto)) return [];
  const out: string[] = [];
  for (const p of String(sku_texto).split(/[,;|\r\n]+/)) {
    const s = p.trim().toUpperCase();
    if (s && !out.includes(s)) out.push(s);
  }
  return out;
}

/** Añade un SKU seleccionado manualmente sin duplicarlo. */
export function agregarSku(sku_texto: string | null | undefined, sku: string): string {
  const skus = skusDePrereserva(sku_texto);
  const nuevo = sku.trim().toUpperCase();
  if (nuevo && !skus.includes(nuevo)) skus.push(nuevo);
  return skus.join(", ");
}

export function quitarSku(sku_texto: string | null | undefined, sku: string): string {
  return skusDePrereserva(sku_texto)
    .filter((s) => s !== sku.trim().toUpperCase())
    .join(", ");
}

/** Documento parcialmente oculto para el listado (se ve completo en el detalle). */
export function docOculto(dni: string | null | undefined): string {
  const v = (dni ?? "").trim();
  if (!v) return "—";
  if (v.length <= 3) return "•".repeat(v.length);
  return "•".repeat(Math.max(v.length - 3, 1)) + v.slice(-3);
}

/** Cliente ya resuelto por el inbound. */
export function clienteIdentificado(p: Partial<Prereserva> | null | undefined): boolean {
  return !!p?.cliente_id;
}

// ---------------------------------------------------------------------------
// Listado: búsqueda, filtro y orden (compartidos por UI y tests)
// ---------------------------------------------------------------------------

const norm = (v: unknown) => (v == null ? "" : String(v).toUpperCase());

export function coincideBusqueda(p: Prereserva, termino: string): boolean {
  const q = termino.trim().toUpperCase();
  if (!q) return true;
  return [
    p.nombre,
    p.dni,
    p.telefono,
    p.sku_texto,
    p.texto_disfraz_solicitado,
    p.canal_origen,
    p.alquiler_numero_contrato,
    p.kommo_lead_id,
  ].some((v) => norm(v).includes(q));
}

export interface FiltroPrereservas {
  estado?: PrereservaEstado | "";
  search?: string;
}

/** Filtra por estado ALMACENADO + búsqueda, y ordena por recepción reciente primero. */
export function filtrarPrereservas(rows: Prereserva[], f: FiltroPrereservas = {}): Prereserva[] {
  const { estado = "", search = "" } = f;
  return rows
    .filter((r) => (estado ? r.estado === estado : true))
    .filter((r) => coincideBusqueda(r, search))
    .slice()
    .sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at));
}

// ---------------------------------------------------------------------------
// Conversión
// ---------------------------------------------------------------------------

export interface ResumenConversion {
  cliente: string;
  documento: string;
  skus: string[];
  fechaRecoge: string | null;
  fechaDevuelve: string | null;
  total: number;
  aCuenta: number;
  leadId: number | null;
}

export function resumenConversion(p: Prereserva): ResumenConversion {
  return {
    cliente: (p.nombre ?? "").trim() || "—",
    documento: (p.dni ?? "").trim() || "—",
    skus: skusDePrereserva(p.sku_texto),
    fechaRecoge: p.fecha_recoge,
    fechaDevuelve: p.fecha_devuelve,
    total: Number(p.total ?? 0),
    aCuenta: Number(p.a_cuenta ?? 0),
    leadId: p.kommo_lead_id ?? null,
  };
}

/** Mensaje accionable a partir del error devuelto por la Edge Function. */
export function mensajeErrorConversion(raw: unknown): string {
  const msg = raw instanceof Error ? raw.message : typeof raw === "string" ? raw : "";
  const m = msg.trim();
  if (!m) return "No se pudo convertir la prereserva. Revisa los datos e inténtalo de nuevo.";
  if (/SKU/i.test(m) && /no encontrad|inactiv|ambigu/i.test(m)) {
    return "El SKU indicado no existe, está inactivo o es ambiguo. Selecciona el disfraz correcto.";
  }
  if (/disponible/i.test(m)) return "El disfraz no está disponible para alquiler en este momento.";
  if (/traslado/i.test(m)) return "El disfraz requiere traslado antes de entregarse.";
  if (/fecha/i.test(m)) return "Faltan fechas o son inconsistentes: corrige recojo y devolución.";
  if (/faltan|faltantes/i.test(m)) return "Faltan datos obligatorios en la prereserva: complétalos y reintenta.";
  return m.slice(0, 300);
}

/** Texto legible del origen del emparejamiento automático de cliente. */
export function etiquetaOrigenMatch(origen: string | null | undefined): string | null {
  switch (origen) {
    case "CONTACTO": return "por contacto Kommo";
    case "DNI": return "por documento";
    case "TELEFONO": return "por teléfono";
    case "MANUAL": return "elegido manualmente";
    case "NUEVO": return "cliente nuevo";
    default: return null;
  }
}

/** Motivo por el que el emparejamiento automático no eligió cliente (ambigüedad o conflicto). */
export function motivoMatchPendiente(row: { match?: any } | null | undefined): string | null {
  const m = row?.match;
  if (!m || (m.motivo !== "ambiguo" && m.motivo !== "conflicto")) return null;
  return typeof m.detalle === "string" ? m.detalle : "Requiere revisión de identidad.";
}
