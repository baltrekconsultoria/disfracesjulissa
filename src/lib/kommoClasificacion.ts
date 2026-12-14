// Clasificación operativa de envíos a Kommo para el panel de Alquileres.
// Solo lectura: nunca decide reintentos, solo cómo se presentan.
import { MAX_INTENTOS_ENVIO } from "./kommoEnvioEtiqueta";

export type GrupoIncidencia = "cola" | "revision" | "historial";

export interface EnvioIncidencia {
  id: string;
  numero_contrato: string;
  tipo: "ACEPTADO" | "RECIBI";
  estado: string;
  intentos: number;
  reintentable: boolean;
  ultimo_intento_at: string | null;
  mensaje_usuario: string | null;
  ultimo_error: string | null;
  /** Estado del alquiler vinculado (null si no se encontró). */
  alquiler_estado?: string | null;
  /** Cierre administrativo documentado (respuesta.revision_cerrada); el error original se conserva. */
  revision_cerrada?: { motivo?: string; at?: string } | null;
}

/** Ventana en la que un error reciente sigue siendo operativo aunque el contrato ya se haya devuelto. */
export const DIAS_OPERATIVOS = 30;
const ESTADOS_CERRADOS = new Set(["devuelto", "finalizado", "cerrado"]);
const ESTADOS_ANULADOS = new Set(["anulado", "cancelado"]);

export function clasificarEnvio(e: EnvioIncidencia, ahora: Date = new Date()): GrupoIncidencia | null {
  if (e.estado === "enviado_kommo") return null;
  const agotado = (e.intentos ?? 0) >= MAX_INTENTOS_ENVIO;
  if (e.estado === "pendiente" || e.estado === "procesando") return "cola";
  if (e.estado === "error" && e.reintentable && !agotado) return "cola";
  if (e.revision_cerrada) return "historial";
  // error bloqueado o agotado
  const alq = (e.alquiler_estado ?? "").toLowerCase();
  if (ESTADOS_ANULADOS.has(alq)) return "historial";
  const ref = e.ultimo_intento_at ? new Date(e.ultimo_intento_at).getTime() : 0;
  const reciente = ahora.getTime() - ref <= DIAS_OPERATIVOS * 86_400_000;
  const operativo = alq !== "" && !ESTADOS_CERRADOS.has(alq);
  return operativo || reciente ? "revision" : "historial";
}

/** Motivo breve y sin promesas de reintento automático. */
export function motivoResumido(e: EnvioIncidencia): string {
  const raw = `${e.mensaje_usuario ?? ""} ${e.ultimo_error ?? ""}`;
  if (/celular|tel[eé]fono/i.test(raw)) return "Celular del cliente no válido";
  if (/varios leads|m[uú]ltiples leads|MULTIPLE_LEADS|varias conversaciones/i.test(raw)) return "Varios Leads abiertos";
  if (/conflicto de casillas/i.test(raw)) return "Conflicto de casillas en el Lead";
  if (/identidad|IDENTITY_CONFLICT/i.test(raw)) return "Conflicto de identidad";
  if (/etapa/i.test(raw)) return "Conflicto de etapa en Kommo";
  if (/incierto|UNCERTAIN/i.test(raw)) return "Resultado incierto en Kommo";
  if (/partes demasiado grandes/i.test(raw)) return "Archivo rechazado por tamaño";
  if (ESTADOS_ANULADOS.has((e.alquiler_estado ?? "").toLowerCase())) return "Contrato anulado";
  if (/no respondi[oó]/i.test(raw)) return "Kommo no respondió";
  return raw.trim() ? "Error de envío" : "Sin detalle";
}

/** Etiqueta del estado real; nunca dice «pendiente de enviar» si está agotado o bloqueado. */
export function estadoReal(e: EnvioIncidencia): string {
  if (e.estado === "procesando") return "Procesando";
  if (e.estado === "pendiente") return "En cola";
  if (e.revision_cerrada) return "Revisión cerrada";
  if (ESTADOS_ANULADOS.has((e.alquiler_estado ?? "").toLowerCase())) return "Anulado";
  if (!e.reintentable) return "Bloqueado";
  if ((e.intentos ?? 0) >= MAX_INTENTOS_ENVIO) return "Reintentos agotados";
  return "En cola de reintento";
}

export interface ResumenIncidencias {
  registros: Record<GrupoIncidencia, number>;
  contratos: Record<GrupoIncidencia, number>;
  porTipo: Record<GrupoIncidencia, { ACEPTADO: number; RECIBI: number }>;
  contratosRevision: Set<string>;
}

export function resumir(envios: EnvioIncidencia[], ahora: Date = new Date()): ResumenIncidencias {
  const registros = { cola: 0, revision: 0, historial: 0 };
  const sets = { cola: new Set<string>(), revision: new Set<string>(), historial: new Set<string>() };
  const porTipo = {
    cola: { ACEPTADO: 0, RECIBI: 0 },
    revision: { ACEPTADO: 0, RECIBI: 0 },
    historial: { ACEPTADO: 0, RECIBI: 0 },
  };
  for (const e of envios) {
    const g = clasificarEnvio(e, ahora);
    if (!g) continue;
    registros[g]++;
    sets[g].add(e.numero_contrato);
    porTipo[g][e.tipo]++;
  }
  return {
    registros,
    contratos: { cola: sets.cola.size, revision: sets.revision.size, historial: sets.historial.size },
    porTipo,
    contratosRevision: sets.revision,
  };
}
