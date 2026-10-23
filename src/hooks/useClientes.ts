import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { toast } from "sonner";
import { variantesTelefonoBusqueda } from "@/lib/telefono";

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
  const variantes = variantesTelefonoBusqueda(clean);
  return useQuery({
    queryKey: ["clientes-by-telefono", clean],
    enabled: variantes.length > 0,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("clientes")
        .select("id, nombre, dni, telefono, direccion")
        .eq("activo", true)
        .in("telefono", variantes)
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

const ESTADOS_EN_CURSO = ["reservado", "activo", "vencido", "observado"];

export interface ClienteUsage {
  alquileres: number;
  enCurso: number;
  contratos: number;
}

/** Cuenta historial del cliente para decidir si se puede borrar de raíz. */
export function useClienteUsage(clienteId: string | null) {
  return useQuery({
    queryKey: ["cliente-usage", clienteId],
    enabled: !!clienteId,
    staleTime: 0,
    queryFn: async (): Promise<ClienteUsage> => {
      const [alqRes, contRes] = await Promise.all([
        supabase.from("alquileres").select("id, estado").eq("cliente_id", clienteId!),
        supabase
          .from("contratos")
          .select("numero_contrato", { count: "exact", head: true })
          .eq("cliente_id", clienteId!),
      ]);
      if (alqRes.error) throw alqRes.error;
      const rows = alqRes.data ?? [];
      return {
        alquileres: rows.length,
        enCurso: rows.filter((r: any) => ESTADOS_EN_CURSO.includes(r.estado)).length,
        contratos: contRes.count ?? 0,
      };
    },
  });
}

function invalidarClientes(qc: ReturnType<typeof useQueryClient>) {
  qc.invalidateQueries({ queryKey: ["clientes"] });
  qc.invalidateQueries({ queryKey: ["cliente-by-dni"] });
  qc.invalidateQueries({ queryKey: ["clientes-by-telefono"] });
  qc.invalidateQueries({ queryKey: ["clientes-by-nombre"] });
  qc.invalidateQueries({ queryKey: ["cliente-usage"] });
  qc.invalidateQueries({ queryKey: ["alquileres"] });
}

async function llamarDelete(clienteId: string, modo: "hard" | "archive") {
  const { data, error } = await supabase.functions.invoke("admin-delete-cliente", {
    body: { cliente_id: clienteId, modo },
  });
  if (error) {
    // El cuerpo de error (409/403/404) viene en la respuesta
    let detalle = error.message;
    try {
      const ctx: any = (error as any).context;
      const body = ctx && typeof ctx.json === "function" ? await ctx.json() : null;
      if (body?.error) detalle = body.error;
    } catch {
      /* usa mensaje genérico */
    }
    throw new Error(detalle);
  }
  if ((data as any)?.error) throw new Error((data as any).error);
  return data as any;
}

/** Borrado de raíz (solo administradores, bloqueado si hay alquileres en curso). */
export function useDeleteCliente() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ clienteId }: { clienteId: string }) => llamarDelete(clienteId, "hard"),
    onSuccess: (data) => {
      invalidarClientes(qc);
      const r = data?.resumen;
      toast.success(
        r
          ? `Cliente eliminado (${r.contratos} contratos, ${r.alquileres} alquileres)`
          : "Cliente eliminado"
      );
    },
    onError: (e: Error) => toast.error(e.message),
  });
}

/** Oculta el cliente de las listas sin tocar su historial. */
export function useArchiveCliente() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ clienteId }: { clienteId: string }) => llamarDelete(clienteId, "archive"),
    onSuccess: () => {
      invalidarClientes(qc);
      toast.success("Cliente oculto de la lista");
    },
    onError: (e: Error) => toast.error(e.message),
  });
}
