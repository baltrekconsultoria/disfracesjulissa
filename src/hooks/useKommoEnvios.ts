import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { toast } from "sonner";
import { enviarContratoAKommo, type MomentoContrato } from "@/lib/kommoContrato";
import type { EnvioIncidencia } from "@/lib/kommoClasificacion";

export interface KommoEnvio {
  id: string;
  numero_contrato: string;
  tipo: MomentoContrato;
  estado: "pendiente" | "procesando" | "enviado_kommo" | "error";
  intentos: number;
  pdf_path: string | null;
  kommo_lead_id: number | null;
  ultimo_error: string | null;
  /** Mensaje en lenguaje claro para el operador. */
  mensaje_usuario: string | null;
  /** false = el sistema no volverá a intentarlo solo; requiere acción. */
  reintentable: boolean;
  proximo_intento_at: string | null;
  ultimo_intento_at: string | null;
  enviado_kommo_at: string | null;
  updated_at: string;
}

const COLUMNAS =
  "id, numero_contrato, tipo, estado, intentos, pdf_path, kommo_lead_id, ultimo_error, mensaje_usuario, reintentable, proximo_intento_at, ultimo_intento_at, enviado_kommo_at, updated_at";

/** Envíos a Kommo de un contrato (ACEPTADO y RECIBÍ). */
export function useKommoEnvios(numeroContrato?: string | null) {
  return useQuery({
    queryKey: ["kommo-envios", numeroContrato],
    enabled: Boolean(numeroContrato),
    staleTime: 30_000,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("kommo_envios")
        .select(COLUMNAS)
        .eq("numero_contrato", numeroContrato!)
        .order("created_at", { ascending: true });
      if (error) throw error;
      return (data ?? []) as unknown as KommoEnvio[];
    },
  });
}

export interface KommoTotales {
  registros: number;
  contratos: number;
  enviados: number;
  noEnviados: number;
}

const PAGINA = 500;

/** Lee TODOS los envíos no enviados (paginado, sin límite fijo) con el estado de su alquiler. */
export async function cargarIncidencias(client = supabase): Promise<EnvioIncidencia[]> {
  const filas: any[] = [];
  for (let desde = 0; ; desde += PAGINA) {
    const { data, error } = await (client as any)
      .from("kommo_envios")
      .select("id, numero_contrato, tipo, estado, intentos, reintentable, ultimo_intento_at, mensaje_usuario, ultimo_error, alquiler_id, revision_cerrada:respuesta->revision_cerrada")
      .neq("estado", "enviado_kommo")
      .order("ultimo_intento_at", { ascending: false, nullsFirst: false })
      .range(desde, desde + PAGINA - 1);
    if (error) throw error;
    filas.push(...(data ?? []));
    if (!data || data.length < PAGINA) break;
  }
  const ids = [...new Set(filas.map((f) => f.alquiler_id).filter(Boolean))] as string[];
  const estados = new Map<string, string>();
  for (let i = 0; i < ids.length; i += 200) {
    const { data, error } = await client.from("alquileres").select("id, estado").in("id", ids.slice(i, i + 200));
    if (error) throw error;
    (data ?? []).forEach((a: any) => estados.set(a.id, a.estado));
  }
  return filas.map((f) => ({ ...f, alquiler_estado: f.alquiler_id ? estados.get(f.alquiler_id) ?? null : null }));
}

/** Cierre administrativo de una revisión: conserva el error y excluye el envío de forma persistente. */
export function useCerrarRevisionKommo() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (p: { envioId: string; motivo: string }) => {
      const { data, error } = await supabase.rpc("cerrar_revision_kommo_envio", { p_envio_id: p.envioId, p_motivo: p.motivo });
      if (error) throw error;
      return data as { ok: boolean; ya_cerrada: boolean };
    },
    onSuccess: (d) => {
      qc.invalidateQueries({ queryKey: ["kommo-pendientes"] });
      qc.invalidateQueries({ queryKey: ["kommo-envios"] });
      toast.success(d?.ya_cerrada ? "La revisión ya estaba cerrada" : "Revisión cerrada. El error original se conserva y no se reenviará.");
    },
    onError: (e: Error) => toast.error("Kommo: " + e.message),
  });
}

/** Conteos reales por consulta agregada (independientes de cualquier paginación). */
export async function cargarTotales(client = supabase): Promise<KommoTotales> {
  const [todos, enviados] = await Promise.all([
    client.from("kommo_envios").select("id", { count: "exact", head: true }),
    client.from("kommo_envios").select("id", { count: "exact", head: true }).eq("estado", "enviado_kommo"),
  ]);
  if (todos.error) throw todos.error;
  if (enviados.error) throw enviados.error;
  // Contratos únicos: paginado de una sola columna.
  const contratos = new Set<string>();
  for (let desde = 0; ; desde += 1000) {
    const { data, error } = await client.from("kommo_envios").select("numero_contrato").order("id").range(desde, desde + 999);
    if (error) throw error;
    (data ?? []).forEach((r: any) => contratos.add(r.numero_contrato));
    if (!data || data.length < 1000) break;
  }
  const registros = todos.count ?? 0;
  const env = enviados.count ?? 0;
  return { registros, contratos: contratos.size, enviados: env, noEnviados: registros - env };
}

/** Tablero de incidencias Kommo del módulo Alquileres. */
export function useKommoIncidencias() {
  return useQuery({
    queryKey: ["kommo-pendientes"],
    staleTime: 30_000,
    refetchInterval: 60_000,
    queryFn: async () => {
      const [envios, totales] = await Promise.all([cargarIncidencias(), cargarTotales()]);
      return { envios, totales };
    },
  });
}

/** Procesa manualmente la cola completa (mismo motor que la tarea automática). */
export function useProcesarColaKommo() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async () => {
      const { data, error } = await supabase.functions.invoke("kommo-retry-queue", { body: {} });
      if (error) throw error;
      return data as any;
    },
    onSuccess: (d) => {
      qc.invalidateQueries({ queryKey: ["kommo-pendientes"] });
      qc.invalidateQueries({ queryKey: ["kommo-envios"] });
      const n = d?.procesados ?? 0;
      toast.success(n ? `Cola procesada: ${n} envío(s)` : "No hay envíos pendientes por procesar");
    },
    onError: (e: Error) => toast.error("Kommo: " + e.message),
  });
}


/**
 * Reintenta un envío YA registrado reutilizando su `pdf_path`.
 * No regenera ni vuelve a subir el PDF.
 */
export function useReenviarKommo() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (p: { envioId: string; numeroContrato: string }) => {
      const { data, error } = await supabase.functions.invoke("kommo-send-contrato", {
        body: { envio_id: p.envioId },
      });
      if (error) throw error;
      if (!(data as any)?.success) {
        throw new Error((data as any)?.resultados?.[0]?.message ?? (data as any)?.message ?? "No se pudo enviar a Kommo");
      }
      return data;
    },
    onSuccess: (d, v) => {
      qc.invalidateQueries({ queryKey: ["kommo-envios", v.numeroContrato] });
      qc.invalidateQueries({ queryKey: ["kommo-pendientes"] });

      const r = (d as any)?.resultados?.[0];
      if (r?.skipped) toast.info(r.message ?? "El envío ya estaba procesado");
      else toast.success("Contrato adjuntado al lead de Kommo");
    },
    onError: (e: Error) => toast.error("Kommo: " + e.message),
  });
}

/**
 * Disparo inicial de un momento (genera el snapshot PDF y encola).
 * Solo debe usarse cuando aún no existe el envío del momento correspondiente.
 */
export function useRegenerarEnvioKommo() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (p: { numeroContrato: string; tipo: MomentoContrato }) => {
      const res = await enviarContratoAKommo(p.numeroContrato, p.tipo);
      if (!res.ok) throw new Error(res.message ?? "No se pudo enviar a Kommo");
      return res;
    },
    onSuccess: (_d, v) => {
      qc.invalidateQueries({ queryKey: ["kommo-envios", v.numeroContrato] });
      toast.success("Contrato enviado a Kommo");
    },
    onError: (e: Error) => toast.error("Kommo: " + e.message),
  });
}
