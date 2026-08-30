import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { toast } from "sonner";

export type TrasladoEstado = "pendiente" | "preparado" | "en_transito" | "en_destino" | "recepcionado" | "cancelado";
export type TrasladoPrioridad = "alta" | "media" | "baja";
export type TrasladoComentarioRol =
  | "solicitante"
  | "preparador"
  | "transportista"
  | "receptor_destino"
  | "recepcionista_final";

export interface Traslado {
  id: string;
  disfraz_id: string;
  alquiler_id: string | null;
  almacen_origen_id: string;
  almacen_destino_id: string;
  ubicacion_destino_final_id: string | null;
  solicitado_por: string;
  fecha_solicitud: string;
  preparado_por: string | null;
  fecha_preparado: string | null;
  trasladado_por: string | null;
  fecha_inicio_traslado: string | null;
  recibido_en_destino_por: string | null;
  fecha_recibido_destino: string | null;
  recepcionado_por: string | null;
  fecha_recepcion: string | null;
  fecha_limite: string;
  estado: TrasladoEstado;
  prioridad: TrasladoPrioridad;
  motivo: string | null;
  notas: string | null;
  created_at: string;
  updated_at: string;
  // Joined
  disfraces?: { sku: string; nombre: string; imagen_url: string | null } | null;
  almacen_origen?: { nombre: string } | null;
  almacen_destino?: { nombre: string } | null;
  ubicacion_destino_final?: { nombre: string; path: string } | null;
  alquileres?: { numero_contrato: string; fecha_recoge: string | null; contratos: { cliente_nombre_snapshot: string } | null } | null;
  solicitante_profile?: { nombre_completo: string } | null;
  preparador_profile?: { nombre_completo: string } | null;
  trasladador_profile?: { nombre_completo: string } | null;
  receptor_destino_profile?: { nombre_completo: string } | null;
  recepcionador_profile?: { nombre_completo: string } | null;
}

export interface TrasladoInsert {
  disfraz_id: string;
  alquiler_id?: string | null;
  almacen_origen_id: string;
  almacen_destino_id: string;
  fecha_limite: string;
  prioridad?: TrasladoPrioridad;
  motivo?: string | null;
  notas?: string | null;
}

export interface TrasladoComentario {
  id: string;
  traslado_id: string;
  rol: TrasladoComentarioRol;
  user_id: string;
  comentario: string;
  created_at: string;
  autor?: { nombre_completo: string } | null;
}

export const TRASLADO_ESTADO_LABELS: Record<TrasladoEstado, string> = {
  pendiente: "Pendiente",
  preparado: "Preparado",
  en_transito: "En tránsito",
  en_destino: "En destino",
  recepcionado: "Recepcionado",
  cancelado: "Cancelado",
};

export const TRASLADO_ESTADO_ORDEN: TrasladoEstado[] = [
  "pendiente",
  "preparado",
  "en_transito",
  "en_destino",
  "recepcionado",
];

export const COMENTARIO_ROL_LABELS: Record<TrasladoComentarioRol, string> = {
  solicitante: "Solicitante",
  preparador: "Preparador (origen)",
  transportista: "Transportista",
  receptor_destino: "Receptor en destino",
  recepcionista_final: "Recepcionista final",
};

async function resolveProfiles<
  T extends {
    solicitado_por?: string | null;
    preparado_por?: string | null;
    trasladado_por?: string | null;
    recibido_en_destino_por?: string | null;
    recepcionado_por?: string | null;
  }
>(rows: T[]) {
  const ids = [
    ...new Set(
      rows
        .flatMap((r) => [
          r.solicitado_por,
          r.preparado_por,
          r.trasladado_por,
          r.recibido_en_destino_por,
          r.recepcionado_por,
        ])
        .filter(Boolean) as string[]
    ),
  ];
  if (ids.length === 0) return rows;
  const { data } = await supabase.from("profiles").select("id, nombre_completo").in("id", ids);
  const map = Object.fromEntries((data ?? []).map((p: any) => [p.id, p.nombre_completo]));
  return rows.map((r: any) => ({
    ...r,
    solicitante_profile: r.solicitado_por ? { nombre_completo: map[r.solicitado_por] ?? "—" } : null,
    preparador_profile: r.preparado_por ? { nombre_completo: map[r.preparado_por] ?? "—" } : null,
    trasladador_profile: r.trasladado_por ? { nombre_completo: map[r.trasladado_por] ?? "—" } : null,
    receptor_destino_profile: r.recibido_en_destino_por
      ? { nombre_completo: map[r.recibido_en_destino_por] ?? "—" }
      : null,
    recepcionador_profile: r.recepcionado_por ? { nombre_completo: map[r.recepcionado_por] ?? "—" } : null,
  }));
}

export function useTraslados(estado?: TrasladoEstado | "todos") {
  return useQuery({
    queryKey: ["traslados", estado ?? "todos"],
    queryFn: async () => {
      let q = supabase
        .from("traslados")
        .select(
          "*, disfraces(sku, nombre, imagen_url), almacen_origen:almacen_origen_id(nombre), almacen_destino:almacen_destino_id(nombre), ubicacion_destino_final:ubicacion_destino_final_id(nombre, path), alquileres!traslados_alquiler_id_fkey(numero_contrato, fecha_recoge, contratos(cliente_nombre_snapshot))"
        )
        .order("fecha_limite", { ascending: true });
      if (estado && estado !== "todos") q = q.eq("estado", estado);
      const { data, error } = await q;
      if (error) throw error;
      const enriched = await resolveProfiles(data as any[]);
      return enriched as Traslado[];
    },
  });
}

export function useTrasladosPendientesCount() {
  return useQuery({
    queryKey: ["traslados-pendientes-count"],
    queryFn: async () => {
      const { count } = await supabase
        .from("traslados")
        .select("id", { count: "exact", head: true })
        .in("estado", ["pendiente", "preparado", "en_transito", "en_destino"]);
      return count ?? 0;
    },
    staleTime: 30000,
  });
}

export function useTrasladoComentarios(trasladoId: string | null) {
  return useQuery({
    queryKey: ["traslado-comentarios", trasladoId],
    enabled: !!trasladoId,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("traslado_comentarios" as any)
        .select("*")
        .eq("traslado_id", trasladoId!)
        .order("created_at", { ascending: true });
      if (error) throw error;
      const rows = (data ?? []) as any[];
      const userIds = [...new Set(rows.map((r) => r.user_id).filter(Boolean))];
      let mapNombres: Record<string, string> = {};
      if (userIds.length > 0) {
        const { data: profs } = await supabase
          .from("profiles")
          .select("id, nombre_completo")
          .in("id", userIds);
        mapNombres = Object.fromEntries((profs ?? []).map((p: any) => [p.id, p.nombre_completo]));
      }
      return rows.map((r) => ({
        ...r,
        autor: r.user_id ? { nombre_completo: mapNombres[r.user_id] ?? "—" } : null,
      })) as TrasladoComentario[];
    },
  });
}

export function useAddTrasladoComentario() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (input: { traslado_id: string; rol: TrasladoComentarioRol; comentario: string }) => {
      const { data: auth } = await supabase.auth.getUser();
      const { error } = await supabase.from("traslado_comentarios" as any).insert({
        traslado_id: input.traslado_id,
        rol: input.rol,
        comentario: input.comentario,
        user_id: auth.user?.id,
      } as any);
      if (error) throw error;
    },
    onSuccess: (_d, v) => {
      qc.invalidateQueries({ queryKey: ["traslado-comentarios", v.traslado_id] });
    },
  });
}

async function addCommentIfAny(
  trasladoId: string,
  rol: TrasladoComentarioRol,
  comentario: string | null | undefined
) {
  if (!comentario?.trim()) return;
  const { data: auth } = await supabase.auth.getUser();
  await supabase.from("traslado_comentarios" as any).insert({
    traslado_id: trasladoId,
    rol,
    comentario: comentario.trim(),
    user_id: auth.user?.id,
  } as any);
}

export function useMarcarPreparado() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, comentario }: { id: string; comentario?: string }) => {
      const { data: auth } = await supabase.auth.getUser();
      const { error } = await supabase
        .from("traslados")
        .update({
          estado: "preparado",
          preparado_por: auth.user?.id,
          fecha_preparado: new Date().toISOString(),
        } as any)
        .eq("id", id);
      if (error) throw error;
      await addCommentIfAny(id, "preparador", comentario);
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["traslados"] });
      qc.invalidateQueries({ queryKey: ["traslados-pendientes-count"] });
      qc.invalidateQueries({ queryKey: ["disfraces"] });
      toast.success("Traslado marcado como preparado");
    },
    onError: (e: Error) => toast.error("Error: " + e.message),
  });
}

export function useIniciarTraslado() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, comentario }: { id: string; comentario?: string }) => {
      const { data: auth } = await supabase.auth.getUser();
      const { error } = await supabase
        .from("traslados")
        .update({
          estado: "en_transito",
          trasladado_por: auth.user?.id,
          fecha_inicio_traslado: new Date().toISOString(),
        } as any)
        .eq("id", id);
      if (error) throw error;
      await addCommentIfAny(id, "transportista", comentario);
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["traslados"] });
      qc.invalidateQueries({ queryKey: ["traslados-pendientes-count"] });
      toast.success("Traslado iniciado");
    },
    onError: (e: Error) => toast.error("Error: " + e.message),
  });
}

export function useConfirmarLlegada() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, comentario }: { id: string; comentario?: string }) => {
      const { data: auth } = await supabase.auth.getUser();
      const { error } = await supabase
        .from("traslados")
        .update({
          estado: "en_destino",
          recibido_en_destino_por: auth.user?.id,
          fecha_recibido_destino: new Date().toISOString(),
        } as any)
        .eq("id", id);
      if (error) throw error;
      await addCommentIfAny(id, "receptor_destino", comentario);
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["traslados"] });
      qc.invalidateQueries({ queryKey: ["traslados-pendientes-count"] });
      qc.invalidateQueries({ queryKey: ["disfraces"] });
      toast.success("Llegada al destino confirmada");
    },
    onError: (e: Error) => toast.error("Error: " + e.message),
  });
}

export function useRecepcionarTraslado() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({
      id,
      ubicacion_destino_final_id,
      comentario,
    }: {
      id: string;
      ubicacion_destino_final_id: string;
      comentario?: string;
    }) => {
      const { data: auth } = await supabase.auth.getUser();
      const { error } = await supabase
        .from("traslados")
        .update({
          estado: "recepcionado",
          recepcionado_por: auth.user?.id,
          fecha_recepcion: new Date().toISOString(),
          ubicacion_destino_final_id,
        } as any)
        .eq("id", id);
      if (error) throw error;
      await addCommentIfAny(id, "recepcionista_final", comentario);
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["traslados"] });
      qc.invalidateQueries({ queryKey: ["traslados-pendientes-count"] });
      qc.invalidateQueries({ queryKey: ["alquileres"] });
      qc.invalidateQueries({ queryKey: ["disfraces"] });
      toast.success("Traslado recepcionado — disfraz reubicado");
    },
    onError: (e: Error) => toast.error("Error: " + e.message),
  });
}

export function useCancelarTraslado() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, motivo }: { id: string; motivo?: string }) => {
      const { error } = await supabase
        .from("traslados")
        .update({ estado: "cancelado", notas: motivo ?? null } as any)
        .eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["traslados"] });
      qc.invalidateQueries({ queryKey: ["alquileres"] });
      toast.success("Traslado cancelado");
    },
    onError: (e: Error) => toast.error("Error: " + e.message),
  });
}
