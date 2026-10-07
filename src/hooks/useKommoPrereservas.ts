import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import type { Prereserva, PrereservaEditable } from "@/lib/prereservas";

/** Sin payload crudo: solo se expone el resultado del emparejamiento (payload->match). */
const COLUMNAS =
  "id, kommo_lead_id, kommo_contact_id, pipeline_id, status_id, kommo_last_modified, nombre, dni, telefono, direccion, fecha_recoge, fecha_devuelve, sku_texto, texto_disfraz_solicitado, total, a_cuenta, medio_pago, canal_origen, cliente_id, cliente_match_origen, estado, faltantes, ultimo_error, alquiler_numero_contrato, revisado_por, revisado_at, created_at, updated_at, match:payload->match";

/** Listado completo reciente. Sin polling agresivo: refresco manual/invalidación. */
export function useKommoPrereservas() {
  return useQuery({
    queryKey: ["kommo-prereservas"],
    queryFn: async (): Promise<Prereserva[]> => {
      const { data, error } = await supabase
        .from("kommo_prereservas")
        .select(COLUMNAS)
        .order("created_at", { ascending: false })
        .limit(200);
      if (error) throw error;
      return (data ?? []) as unknown as Prereserva[];
    },
    staleTime: 60_000,
  });
}

export interface GuardarPrereservaInput {
  id: string;
  cambios: Partial<PrereservaEditable>;
  userId: string | null;
}

/** Guarda las correcciones del operador y sella revisado_por / revisado_at. */
export function useGuardarPrereserva() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, cambios, userId }: GuardarPrereservaInput) => {
      const { error } = await supabase
        .from("kommo_prereservas")
        .update({
          ...cambios,
          revisado_por: userId,
          revisado_at: new Date().toISOString(),
        } as never)
        .eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["kommo-prereservas"] });
    },
  });
}

export interface ConversionResultado {
  numero_contrato: string;
  cliente_id: string;
  cantidad_disfraces: number;
  kommo_lead_id: number | null;
}

/**
 * Conversión: SIEMPRE vía Edge Function (nunca la RPC directa desde el cliente),
 * que es donde vive la autorización de backend.
 */
export function useConvertirPrereserva() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (prereservaId: string): Promise<ConversionResultado> => {
      const { data, error } = await supabase.functions.invoke("kommo-convert-prereserva", {
        body: { prereserva_id: prereservaId },
      });
      if (error) {
        const detalle = (data as any)?.message;
        throw new Error(detalle || error.message);
      }
      if (!data?.success) throw new Error((data as any)?.message ?? "Conversión rechazada.");
      return data as ConversionResultado;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["kommo-prereservas"] });
      qc.invalidateQueries({ queryKey: ["alquileres"] });
    },
  });
}

export interface EventoInbound {
  id: string;
  kommo_lead_id: number;
  pipeline_id: number | null;
  status_id: number | null;
  old_status_id: number | null;
  estado: string;
  intentos: number;
  ultimo_error: string | null;
  motivo_ignorado: string | null;
  created_at: string;
  procesado_at: string | null;
}

/** Diagnóstico solo-lectura de los eventos recibidos del webhook. */
export function useKommoEventosInbound(enabled = true) {
  return useQuery({
    queryKey: ["kommo-eventos-inbound"],
    enabled,
    queryFn: async (): Promise<EventoInbound[]> => {
      const { data, error } = await supabase
        .from("kommo_eventos_inbound")
        .select(
          "id, kommo_lead_id, pipeline_id, status_id, old_status_id, estado, intentos, ultimo_error, motivo_ignorado, created_at, procesado_at",
        )
        .order("created_at", { ascending: false })
        .limit(100);
      if (error) throw error;
      return (data ?? []) as EventoInbound[];
    },
    staleTime: 60_000,
  });
}
