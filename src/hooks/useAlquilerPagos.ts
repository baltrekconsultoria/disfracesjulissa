import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { toast } from "sonner";

export interface AlquilerPago {
  id: string;
  numero_contrato: string;
  monto: number;
  medio_pago: string | null;
  nota: string | null;
  registrado_por: string | null;
  anulado_at: string | null;
  anulado_por: string | null;
  motivo_anulacion: string | null;
  created_at: string;
  updated_at: string;
}

export function useAlquilerPagos(numeroContrato?: string | null) {
  const nc = (numeroContrato ?? "").trim();
  return useQuery({
    queryKey: ["alquiler-pagos", nc],
    enabled: nc.length > 0,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("alquiler_pagos")
        .select("*")
        .eq("numero_contrato", nc)
        .order("created_at", { ascending: true });
      if (error) throw error;
      return (data ?? []) as AlquilerPago[];
    },
  });
}

/** Traduce errores técnicos de permisos a un mensaje entendible. */
export function mensajeErrorPago(e: unknown): string {
  const msg = (e as any)?.message ? String((e as any).message) : String(e ?? "");
  const code = (e as any)?.code ? String((e as any).code) : "";
  if (code === "42501" || /row-level security|permission denied/i.test(msg)) {
    return "No tienes permiso para registrar pagos en alquileres";
  }
  return msg;
}

function invalidar(qc: ReturnType<typeof useQueryClient>) {
  qc.invalidateQueries({ queryKey: ["alquiler-pagos"] });
  qc.invalidateQueries({ queryKey: ["alquiler"] });
  qc.invalidateQueries({ queryKey: ["alquileres"] });
}

export function useRegistrarPago() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (input: {
      numero_contrato: string;
      monto: number;
      medio_pago?: string | null;
      nota?: string | null;
    }) => {
      const { data: auth } = await supabase.auth.getUser();
      const { data, error } = await supabase
        .from("alquiler_pagos")
        .insert({
          numero_contrato: input.numero_contrato,
          monto: input.monto,
          medio_pago: (input.medio_pago ?? null)?.toUpperCase() ?? null,
          nota: (input.nota ?? null)?.toUpperCase() ?? null,
          registrado_por: auth.user?.id ?? null,
        } as any)
        .select()
        .single();
      if (error) throw error;
      return data as AlquilerPago;
    },
    onSuccess: () => {
      invalidar(qc);
      toast.success("Pago registrado");
    },
    onError: (e: Error) => toast.error("Error al registrar el pago: " + mensajeErrorPago(e)),
  });
}

export function useAnularPago() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (input: { id: string; motivo: string }) => {
      const { data: auth } = await supabase.auth.getUser();
      const { data, error } = await supabase
        .from("alquiler_pagos")
        .update({
          anulado_at: new Date().toISOString(),
          anulado_por: auth.user?.id ?? null,
          motivo_anulacion: input.motivo.toUpperCase().trim(),
        } as any)
        .eq("id", input.id)
        .is("anulado_at", null)
        .select()
        .single();
      if (error) throw error;
      return data as AlquilerPago;
    },
    onSuccess: () => {
      invalidar(qc);
      toast.success("Pago anulado");
    },
    onError: (e: Error) => toast.error("Error al anular el pago: " + mensajeErrorPago(e)),
  });
}
