import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { toast } from "sonner";

export const CONSENT_DATOS_VERSION = "v1-2026-07";

export interface Cliente {
  id: string;
  nombre: string;
  dni: string | null;
  telefono: string | null;
  email: string | null;
  direccion: string | null;
  notas: string | null;
  activo: boolean;
  created_at: string;
  updated_at: string;
  acepta_datos_personales?: boolean | null;
  acepta_datos_personales_at?: string | null;
  acepta_datos_personales_version?: string | null;
  /** Identidad CRM ya vinculada a este cliente local (solo lectura en el wizard). */
  kommo_contact_id?: number | null;
  kommo_lead_id?: number | null;
}

export interface ClienteInsert {
  nombre: string;
  dni?: string | null;
  telefono?: string | null;
  email?: string | null;
  direccion?: string | null;
  notas?: string | null;
  acepta_datos_personales?: boolean;
  acepta_datos_personales_at?: string | null;
  acepta_datos_personales_version?: string | null;
}

export function useClientes(search?: string) {
  return useQuery({
    queryKey: ["clientes", search],
    staleTime: 2 * 60 * 1000,
    gcTime: 15 * 60 * 1000,
    queryFn: async () => {
      let query = supabase
        .from("clientes")
        .select("*")
        .eq("activo", true)
        .order("nombre");

      if (search) {
        query = query.or(`nombre.ilike.%${search}%,dni.ilike.%${search}%,telefono.ilike.%${search}%`);
      }

      const { data, error } = await query;
      if (error) throw error;
      return data as Cliente[];
    },
  });
}


export function useClienteByDni(dni: string | null | undefined) {
  const clean = (dni ?? "").trim();
  return useQuery({
    queryKey: ["cliente-by-dni", clean],
    enabled: clean.length >= 7,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("clientes")
        .select("id, nombre, dni, telefono, direccion")
        .eq("activo", true)
        .eq("dni", clean)
        .limit(1);
      if (error) throw error;
      return (data?.[0] ?? null) as Pick<Cliente, "id" | "nombre" | "dni" | "telefono" | "direccion"> | null;
    },
  });
}

export function useClientesByTelefono(telefono: string | null | undefined) {
  const clean = (telefono ?? "").trim();
  return useQuery({
    queryKey: ["clientes-by-telefono", clean],
    enabled: clean.length >= 7,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("clientes")
        .select("id, nombre, dni, telefono, direccion")
        .eq("activo", true)
        .eq("telefono", clean)
        .limit(5);
      if (error) throw error;
      return (data ?? []) as Pick<Cliente, "id" | "nombre" | "dni" | "telefono" | "direccion">[];
    },
  });
}

export function useClientesByNombre(nombre: string | null | undefined) {
  const clean = (nombre ?? "").trim();
  return useQuery({
    queryKey: ["clientes-by-nombre", clean],
    enabled: clean.length >= 4,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("clientes")
        .select("id, nombre, dni, telefono, direccion")
        .eq("activo", true)
        .ilike("nombre", `%${clean}%`)
        .limit(5);
      if (error) throw error;
      return (data ?? []) as Pick<Cliente, "id" | "nombre" | "dni" | "telefono" | "direccion">[];
    },
  });
}

export function useCreateCliente() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (cliente: ClienteInsert) => {
      const { data, error } = await supabase
        .from("clientes")
        .insert(cliente as any)
        .select()
        .single();
      if (error) throw error;
      return data;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["clientes"] });
      qc.invalidateQueries({ queryKey: ["cliente-by-dni"] });
      qc.invalidateQueries({ queryKey: ["clientes-by-telefono"] });
      qc.invalidateQueries({ queryKey: ["clientes-by-nombre"] });
      toast.success("Cliente registrado");
    },
    onError: (e: any) => {
      const code = e?.code ?? "";
      const msg = String(e?.message ?? "");
      if (code === "23505" || msg.includes("duplicate key")) {
        toast.error("Ya existe un cliente activo con ese DNI. Búscalo en la lista.");
      } else {
        toast.error("Error: " + msg);
      }
    },
  });
}

export function useUpdateCliente() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, ...updates }: Partial<Cliente> & { id: string }) => {
      const { data, error } = await supabase
        .from("clientes")
        .update(updates as any)
        .eq("id", id)
        .select()
        .single();
      if (error) throw error;
      return data;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["clientes"] });
      toast.success("Cliente actualizado");
    },
    onError: (e: Error) => toast.error("Error: " + e.message),
  });
}
