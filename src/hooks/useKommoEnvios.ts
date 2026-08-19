import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { toast } from "sonner";
import { enviarContratoAKommo, type MomentoContrato } from "@/lib/kommoContrato";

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

/** Envíos que aún no llegaron a Kommo (tablero de control del módulo Alquileres). */
export function useKommoPendientes() {
  return useQuery({
    queryKey: ["kommo-pendientes"],
    staleTime: 30_000,
    refetchInterval: 60_000,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("kommo_envios")
        .select(COLUMNAS)
        .in("estado", ["pendiente", "procesando", "error"])
        .order("created_at", { ascending: false })
        .limit(50);
      if (error) throw error;
      return (data ?? []) as unknown as KommoEnvio[];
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
