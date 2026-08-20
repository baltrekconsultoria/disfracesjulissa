/**
 * Reglas puras del módulo TRANSFERENCIAS (R-T01 … R-T12).
 *
 * Mapping de estados técnicos existentes (enum `traslado_estado`) a los
 * 3 estados operativos aprobados. NO se cambia el enum en base de datos:
 *
 *   EN PREPARACIÓN  <- pendiente | preparado
 *   EN TRÁNSITO     <- en_transito | en_destino
 *   RECIBIDA        <- recepcionado
 *   (cancelada)     <- cancelado   [solo antes del despacho]
 *
 * Las incidencias (`con discrepancia`, `recepción parcial`) son condiciones
 * derivadas de los items, no estados nuevos.
 */

export type TransferenciaEstadoDB =
  | "pendiente"
  | "preparado"
  | "en_transito"
  | "en_destino"
  | "recepcionado"
  | "cancelado";

export type MacroEstado = "preparacion" | "transito" | "recibida" | "cancelada";

export const MACRO_LABEL: Record<MacroEstado, string> = {
  preparacion: "En preparación",
  transito: "En tránsito",
  recibida: "Recibida",
  cancelada: "Cancelada",
};

export function toMacroEstado(e: TransferenciaEstadoDB): MacroEstado {
  switch (e) {
    case "cancelado":
      return "cancelada";
    case "recepcionado":
      return "recibida";
    case "en_transito":
    case "en_destino":
      return "transito";
    default:
      return "preparacion";
  }
}

/** Estados en los que la unidad está comprometida y por tanto bloqueada (R-T06). */
export const ESTADOS_ACTIVOS: TransferenciaEstadoDB[] = [
  "pendiente",
  "preparado",
  "en_transito",
  "en_destino",
];

/** R-T02: la unidad está logísticamente EN TRÁNSITO (no es un estado maestro). */
export function unidadEnTransito(e: TransferenciaEstadoDB): boolean {
  return e === "en_transito" || e === "en_destino";
}

/** R-T08: solo se puede cancelar ANTES del despacho. */
export function puedeCancelar(e: TransferenciaEstadoDB): boolean {
  return e === "pendiente" || e === "preparado";
}

/** R-T06: ya en preparación la unidad queda reservada logísticamente. */
export function unidadComprometida(e: TransferenciaEstadoDB): boolean {
  return ESTADOS_ACTIVOS.includes(e);
}

// ---------------------------------------------------------------------------
// Checklist origen vs destino (R-T10) — se persiste en `observacion` del item
// con prefijos `FALTA:` (despacho) y `RECEP:` (recepción). Nunca se sobrescribe
// un snapshot con el otro.
// ---------------------------------------------------------------------------

export interface ObservacionParsed {
  /** Piezas reportadas faltantes por el preparador en ORIGEN. */
  origen: string[];
  /** Fallas/faltantes detectados por el recepcionista en DESTINO. */
  destino: string[];
  /** Otras notas libres. */
  otros: string[];
}

export function parseObservacion(obs: string | null | undefined): ObservacionParsed {
  const parts = (obs ?? "")
    .split("|")
    .map((s) => s.trim())
    .filter(Boolean);
  return {
    origen: parts.filter((p) => p.toUpperCase().startsWith("FALTA:")),
    destino: parts.filter((p) => p.toUpperCase().startsWith("RECEP:")),
    otros: parts.filter(
      (p) => !p.toUpperCase().startsWith("FALTA:") && !p.toUpperCase().startsWith("RECEP:")
    ),
  };
}

/** Compone la observación conservando ambos snapshots (R-T10). */
export function composeObservacion(p: {
  origen?: string[];
  destino?: string[];
  otros?: string[];
}): string | null {
  const all = [...(p.origen ?? []), ...(p.otros ?? []), ...(p.destino ?? [])]
    .map((s) => s.trim())
    .filter(Boolean);
  return all.length ? all.join(" | ") : null;
}

/** Reemplaza solo el snapshot de ORIGEN, preservando el de destino. */
export function setSnapshotOrigen(obs: string | null, faltantes: string[]): string | null {
  const p = parseObservacion(obs);
  return composeObservacion({
    origen: faltantes.length ? [`FALTA: ${faltantes.join(", ")}`] : [],
    otros: p.otros,
    destino: p.destino,
  });
}

/** Reemplaza solo el snapshot de DESTINO, preservando el de origen. */
export function setSnapshotDestino(obs: string | null, entradas: string[]): string | null {
  const p = parseObservacion(obs);
  return composeObservacion({ origen: p.origen, otros: p.otros, destino: entradas });
}

// ---------------------------------------------------------------------------
// Recepción por unidad (R-T03 / R-T07)
// ---------------------------------------------------------------------------

export interface ItemLike {
  id: string;
  ubicacion_destino_final_id: string | null;
  observacion: string | null;
}

export function itemRecibido(it: ItemLike): boolean {
  return !!it.ubicacion_destino_final_id;
}

/** R-T04: recibido pero con discrepancia física/piezas => no disponible. */
export function itemConDiscrepancia(it: ItemLike): boolean {
  const p = parseObservacion(it.observacion);
  return p.destino.length > 0 || p.origen.length > 0;
}

export interface ResumenRecepcion {
  total: number;
  recibidos: number;
  pendientes: number;
  conDiscrepancia: number;
  /** 100% de unidades recibidas => cierre normal permitido. */
  completa: boolean;
  /** Hay unidades recibidas pero no todas => recepción parcial abierta. */
  parcial: boolean;
  porcentaje: number;
}

export function resumenRecepcion(items: ItemLike[]): ResumenRecepcion {
  const total = items.length;
  const recibidos = items.filter(itemRecibido).length;
  const pendientes = total - recibidos;
  const conDiscrepancia = items.filter(itemConDiscrepancia).length;
  return {
    total,
    recibidos,
    pendientes,
    conDiscrepancia,
    completa: total > 0 && pendientes === 0,
    parcial: recibidos > 0 && pendientes > 0,
    porcentaje: total ? Math.round((recibidos / total) * 100) : 0,
  };
}

/** R-T09: valida un escaneo contra las unidades de la transferencia. */
export type ScanResultado =
  | { tipo: "ok"; itemId: string }
  | { tipo: "ya_recibido"; itemId: string }
  | { tipo: "no_pertenece" };

export function resolverEscaneo(
  items: (ItemLike & { disfraz_id: string; sku?: string | null })[],
  disfrazId: string | null,
  textoCrudo: string
): ScanResultado {
  const raw = textoCrudo.trim().toUpperCase();
  const match =
    items.find((i) => disfrazId && i.disfraz_id === disfrazId) ??
    items.find((i) => (i.sku ?? "").toUpperCase() === raw);
  if (!match) return { tipo: "no_pertenece" };
  if (itemRecibido(match)) return { tipo: "ya_recibido", itemId: match.id };
  return { tipo: "ok", itemId: match.id };
}
