import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { toast } from "sonner";
import { puedeCancelar, ESTADOS_ACTIVOS, itemConDiscrepancia } from "@/lib/transferencias";


export type TransferenciaEstado =
  | "pendiente"
  | "preparado"
  | "en_transito"
  | "en_destino"
  | "recepcionado"
  | "cancelado";

export type TransferenciaPrioridad = "alta" | "media" | "baja";

export type TransferenciaComentarioRol =
  | "solicitante"
  | "preparador"
  | "transportista"
  | "receptor_destino"
  | "recepcionista_final";

export interface TransferenciaItem {
  id: string;
  transferencia_id: string;
  disfraz_id: string;
  ubicacion_origen_id: string | null;
  ubicacion_destino_final_id: string | null;
  recepcionado_at: string | null;
  recepcionado_por: string | null;
  observacion: string | null;
  created_at: string;
  disfraces?: {
    sku: string;
    nombre: string;
    talla: string | null;
    imagen_url: string | null;
    estado_alquiler: string;
  } | null;
  ubicacion_origen?: { nombre: string; path: string } | null;
  ubicacion_destino_final?: { nombre: string; path: string } | null;
}

export interface Transferencia {
  id: string;
  codigo: string;
  almacen_origen_id: string;
  almacen_destino_id: string;
  estado: TransferenciaEstado;
  prioridad: TransferenciaPrioridad;
  motivo: string | null;
  notas: string | null;
  fecha_limite: string;
  total_items: number;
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
  created_at: string;
  updated_at: string;
  almacen_origen?: { nombre: string } | null;
  almacen_destino?: { nombre: string } | null;
  solicitante_profile?: { nombre_completo: string } | null;
  preparador_profile?: { nombre_completo: string } | null;
  trasladador_profile?: { nombre_completo: string } | null;
  receptor_destino_profile?: { nombre_completo: string } | null;
  recepcionador_profile?: { nombre_completo: string } | null;
}

export const TRANSFERENCIA_ESTADO_LABELS: Record<TransferenciaEstado, string> = {
  pendiente: "Pendiente",
  preparado: "Preparado",
  en_transito: "En tránsito",
  en_destino: "En destino",
  recepcionado: "Recepcionado",
  cancelado: "Cancelado",
};

export const COMENTARIO_ROL_LABELS: Record<TransferenciaComentarioRol, string> = {
  solicitante: "Solicitante",
  preparador: "Preparador",
  transportista: "Transportista",
  receptor_destino: "Receptor en destino",
  recepcionista_final: "Recepcionista final",
};

async function enrichProfiles(rows: any[]) {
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
  let map: Record<string, string> = {};
  if (ids.length) {
    const { data } = await supabase.from("profiles").select("id, nombre_completo").in("id", ids);
    map = Object.fromEntries((data ?? []).map((p: any) => [p.id, p.nombre_completo]));
  }
  return rows.map((r: any) => ({
    ...r,
    solicitante_profile: r.solicitado_por ? { nombre_completo: map[r.solicitado_por] ?? "—" } : null,
    preparador_profile: r.preparado_por ? { nombre_completo: map[r.preparado_por] ?? "—" } : null,
    trasladador_profile: r.trasladado_por ? { nombre_completo: map[r.trasladado_por] ?? "—" } : null,
    receptor_destino_profile: r.recibido_en_destino_por
      ? { nombre_completo: map[r.recibido_en_destino_por] ?? "—" }
      : null,
    recepcionador_profile: r.recepcionado_por
      ? { nombre_completo: map[r.recepcionado_por] ?? "—" }
      : null,
  })) as Transferencia[];
}

export function useTransferencias(estado?: TransferenciaEstado | "todos") {
  return useQuery({
    queryKey: ["transferencias", estado ?? "todos"],
    queryFn: async () => {
      let q = supabase
        .from("transferencias" as any)
        .select(
          "*, almacen_origen:almacen_origen_id(nombre), almacen_destino:almacen_destino_id(nombre)"
        )
        .order("fecha_limite", { ascending: true });
      if (estado && estado !== "todos") q = q.eq("estado", estado);
      const { data, error } = await q;
      if (error) throw error;
      return await enrichProfiles((data ?? []) as any[]);
    },
  });
}

export function useTransferenciasPendientesCount() {
  return useQuery({
    queryKey: ["transferencias-pendientes-count"],
    queryFn: async () => {
      const { count } = await supabase
        .from("transferencias" as any)
        .select("id", { count: "exact", head: true })
        .in("estado", ["pendiente", "preparado", "en_transito", "en_destino"]);
      return count ?? 0;
    },
    staleTime: 30000,
  });
}

export function useTransferencia(id: string | null) {
  return useQuery({
    queryKey: ["transferencia", id],
    enabled: !!id,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("transferencias" as any)
        .select(
          "*, almacen_origen:almacen_origen_id(nombre), almacen_destino:almacen_destino_id(nombre)"
        )
        .eq("id", id!)
        .maybeSingle();
      if (error) throw error;
      const [t] = await enrichProfiles(data ? [data] : []);
      return t ?? null;
    },
  });
}

export function useTransferenciaItems(transferenciaId: string | null) {
  return useQuery({
    queryKey: ["transferencia-items", transferenciaId],
    enabled: !!transferenciaId,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("transferencia_items" as any)
        .select(
          "*, disfraces(sku, nombre, talla, imagen_url, estado_alquiler), ubicacion_origen:ubicacion_origen_id(nombre, path), ubicacion_destino_final:ubicacion_destino_final_id(nombre, path)"
        )
        .eq("transferencia_id", transferenciaId!)
        .order("created_at");
      if (error) throw error;
      return (data ?? []) as unknown as TransferenciaItem[];
    },
  });
}

export function useTransferenciaComentarios(transferenciaId: string | null) {
  return useQuery({
    queryKey: ["transferencia-comentarios", transferenciaId],
    enabled: !!transferenciaId,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("transferencia_comentarios" as any)
        .select("*")
        .eq("transferencia_id", transferenciaId!)
        .order("created_at");
      if (error) throw error;
      const rows = (data ?? []) as any[];
      const userIds = [...new Set(rows.map((r) => r.user_id).filter(Boolean))];
      let map: Record<string, string> = {};
      if (userIds.length) {
        const { data: profs } = await supabase
          .from("profiles")
          .select("id, nombre_completo")
          .in("id", userIds);
        map = Object.fromEntries((profs ?? []).map((p: any) => [p.id, p.nombre_completo]));
      }
      return rows.map((r) => ({
        ...r,
        autor: r.user_id ? { nombre_completo: map[r.user_id] ?? "—" } : null,
      }));
    },
  });
}

async function addCommentIfAny(
  transferenciaId: string,
  rol: TransferenciaComentarioRol,
  comentario?: string | null
) {
  if (!comentario?.trim()) return;
  const { data: auth } = await supabase.auth.getUser();
  const { error } = await supabase.from("transferencia_comentarios" as any).insert({
    transferencia_id: transferenciaId,
    rol,
    comentario: comentario.trim(),
    user_id: auth.user?.id,
  } as any);
  if (error) throw error;
}


export interface CrearTransferenciaInput {
  almacen_origen_id: string;
  almacen_destino_id: string;
  fecha_limite: string;
  prioridad: TransferenciaPrioridad;
  motivo?: string | null;
  notas?: string | null;
  items: { disfraz_id: string; ubicacion_origen_id: string | null }[];
}

export function useCrearTransferencia() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (input: CrearTransferenciaInput) => {
      const { data: auth } = await supabase.auth.getUser();
      if (!auth.user) throw new Error("No autenticado");

      // R-T06 (doble validación, no solo UI): ninguna unidad puede estar ya
      // incluida en otra transferencia activa.
      if (input.items.length > 0) {
        const { data: yaComprometidos, error: e0 } = await supabase
          .from("transferencia_items" as any)
          .select("disfraz_id, transferencias!inner(codigo, estado)")
          .in(
            "disfraz_id",
            input.items.map((i) => i.disfraz_id)
          )
          .in("transferencias.estado", ESTADOS_ACTIVOS);
        if (e0) throw e0;
        if ((yaComprometidos ?? []).length > 0) {
          const detalle = (yaComprometidos as any[])
            .map((r) => r.transferencias?.codigo)
            .filter(Boolean)
            .join(", ");
          throw new Error(
            `Hay unidades ya comprometidas en otra transferencia activa (${detalle}). Quítalas del lote antes de continuar.`
          );
        }
      }

      const { data: header, error: e1 } = await supabase
        .from("transferencias" as any)
        .insert({
          almacen_origen_id: input.almacen_origen_id,
          almacen_destino_id: input.almacen_destino_id,
          fecha_limite: input.fecha_limite,
          prioridad: input.prioridad,
          motivo: input.motivo ?? null,
          notas: input.notas ?? null,
          solicitado_por: auth.user.id,
        } as any)
        .select()
        .single();
      if (e1) throw e1;
      const transferenciaId = (header as any).id;

      if (input.items.length > 0) {
        const { error: e2 } = await supabase.from("transferencia_items" as any).insert(
          input.items.map((it) => ({
            transferencia_id: transferenciaId,
            disfraz_id: it.disfraz_id,
            ubicacion_origen_id: it.ubicacion_origen_id,
          })) as any
        );
        if (e2) throw e2;
      }
      return header as any;
    },
    onSuccess: (h: any) => {
      qc.invalidateQueries({ queryKey: ["transferencias"] });
      qc.invalidateQueries({ queryKey: ["transferencias-pendientes-count"] });
      toast.success(`Transferencia ${h.codigo} creada`);
    },
    onError: (e: Error) => toast.error("Error: " + e.message),
  });
}

export function useMarcarPreparadoTrans() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, comentario }: { id: string; comentario?: string }) => {
      const { data: auth } = await supabase.auth.getUser();
      const { error } = await supabase
        .from("transferencias" as any)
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
      qc.invalidateQueries({ queryKey: ["transferencias"] });
      qc.invalidateQueries({ queryKey: ["transferencias-pendientes-count"] });
      qc.invalidateQueries({ queryKey: ["disfraces"] });
      toast.success("Transferencia marcada como preparada");
    },
    onError: (e: Error) => toast.error("Error: " + e.message),
  });
}

export function useIniciarTransferencia() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, comentario }: { id: string; comentario?: string }) => {
      const { data: auth } = await supabase.auth.getUser();
      const { error } = await supabase
        .from("transferencias" as any)
        .update({
          estado: "en_transito",
          trasladado_por: auth.user?.id,
          fecha_inicio_traslado: new Date().toISOString(),
        } as any)
        .eq("id", id);
      if (error) throw error;
      // R-T11: el despacho siempre queda en el timeline, con o sin comentario.
      await addCommentIfAny(
        id,
        "transportista",
        comentario?.trim() ? `DESPACHADA: ${comentario.trim()}` : "DESPACHADA"
      );
    },

    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["transferencias"] });
      qc.invalidateQueries({ queryKey: ["transferencias-pendientes-count"] });
      toast.success("Tránsito iniciado");
    },
    onError: (e: Error) => toast.error("Error: " + e.message),
  });
}

export function useConfirmarLlegadaTrans() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, comentario }: { id: string; comentario?: string }) => {
      const { data: auth } = await supabase.auth.getUser();
      const { error } = await supabase
        .from("transferencias" as any)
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
      qc.invalidateQueries({ queryKey: ["transferencias"] });
      qc.invalidateQueries({ queryKey: ["transferencias-pendientes-count"] });
      qc.invalidateQueries({ queryKey: ["disfraces"] });
      toast.success("Llegada confirmada");
    },
    onError: (e: Error) => toast.error("Error: " + e.message),
  });
}

export function useAsignarUbicacionItem() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({
      itemId,
      ubicacionId,
      transferenciaId,
    }: {
      itemId: string;
      ubicacionId: string | null;
      transferenciaId: string;
    }) => {
      const { data: auth } = await supabase.auth.getUser();
      const patch: any = { ubicacion_destino_final_id: ubicacionId };
      if (ubicacionId) {
        patch.recepcionado_at = new Date().toISOString();
        patch.recepcionado_por = auth.user?.id;
      } else {
        patch.recepcionado_at = null;
        patch.recepcionado_por = null;
      }
      const { error } = await supabase
        .from("transferencia_items" as any)
        .update(patch)
        .eq("id", itemId);
      if (error) throw error;
      return { transferenciaId };
    },
    onSuccess: (r) => {
      // La recepción por unidad ya reubica el disfraz y registra el movimiento
      // en base de datos (trigger trg_transferencia_item_recepcion).
      qc.invalidateQueries({ queryKey: ["transferencia-items", r.transferenciaId] });
      qc.invalidateQueries({ queryKey: ["disfraces"] });
      qc.invalidateQueries({ queryKey: ["movimientos"] });
    },
    onError: (e: Error) => toast.error("Error: " + e.message),
  });
}

/**
 * R-T07 — Cierre de la recepción.
 * - Cierre normal: solo con 100% de unidades recibidas.
 * - Cierre explícito con discrepancia: requiere `conDiscrepancia` + motivo y
 *   depende del SQL pendiente `20260820_transferencias_cierre_funcional.sql`
 *   (el trigger actual exige ubicación final en todos los items).
 */
export function useFinalizarRecepcion() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({
      id,
      comentario,
      conDiscrepancia,
      pendientes = 0,
    }: {
      id: string;
      comentario?: string;
      conDiscrepancia?: boolean;
      pendientes?: number;
    }) => {
      const { data: auth } = await supabase.auth.getUser();
      const base: Record<string, unknown> = {
        estado: "recepcionado",
        recepcionado_por: auth.user?.id,
        fecha_recepcion: new Date().toISOString(),
      };
      const run = (payload: Record<string, unknown>) =>
        supabase.from("transferencias" as any).update(payload as any).eq("id", id);

      const { error } = await run(
        conDiscrepancia ? { ...base, cerrada_con_discrepancia: true } : base
      );

      if (error) {
        // La columna/flag existe solo tras aplicar el SQL pendiente. NO hay
        // fallback: cerrar una transferencia parcial sin el flag DB perdería
        // la trazabilidad del faltante.
        if (
          conDiscrepancia &&
          (/cerrada_con_discrepancia/i.test(error.message) ||
            /Faltan .* items por recepcionar/i.test(error.message))
        ) {
          throw new Error(
            "Cierre con discrepancia: funcionalidad preparada pero pendiente de habilitar en base de datos. La transferencia queda abierta con las unidades faltantes registradas."
          );
        }
        throw error;
      }

      // Trazabilidad SOLO después de un cierre efectivo (R-T05 / R-T11).
      try {
        await addCommentIfAny(
          id,
          "recepcionista_final",
          conDiscrepancia
            ? `CIERRE CON DISCREPANCIA — ${pendientes} unidad(es) no recibida(s)${
                comentario?.trim() ? `: ${comentario.trim()}` : ""
              }`
            : comentario
        );
      } catch {
        // El cierre ya es válido: no se revierte, solo se avisa del fallo de bitácora.
        toast.warning("Cierre registrado, pero no se pudo guardar el comentario de trazabilidad");
      }
    },

    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["transferencias"] });
      qc.invalidateQueries({ queryKey: ["transferencias-pendientes-count"] });
      qc.invalidateQueries({ queryKey: ["disfraces"] });
      qc.invalidateQueries({ queryKey: ["disfraces-comprometidos"] });
      qc.invalidateQueries({ queryKey: ["movimientos"] });
      toast.success("Transferencia recepcionada");
    },
    onError: (e: Error) => toast.error("Error: " + e.message),
  });
}

/**
 * R-T04 — La unidad llegó físicamente pero con daño / pieza faltante:
 * queda recibida y marcada `observado` (estado maestro existente), lo que la
 * deriva al circuito ya existente de Lavandería / Taller. No es un flujo nuevo.
 */
export function useMarcarObservadoPorDiscrepancia() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ disfrazId }: { disfrazId: string; transferenciaId?: string }) => {
      const { error } = await supabase
        .from("disfraces")
        .update({ estado_alquiler: "observado" })
        .eq("id", disfrazId);
      if (error) throw error;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["disfraces"] });
    },
    onError: (e: Error) => toast.error("No se pudo marcar observado: " + e.message),
  });
}


/** R-T08 — Cancelar SOLO antes del despacho. Se libera el compromiso de las unidades. */
export function useCancelarTransferencia() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, motivo }: { id: string; motivo?: string }) => {
      const { data: actual, error: e0 } = await supabase
        .from("transferencias" as any)
        .select("estado")
        .eq("id", id)
        .maybeSingle();
      if (e0) throw e0;
      const estado = (actual as any)?.estado as TransferenciaEstado | undefined;
      if (!estado || !puedeCancelar(estado)) {
        throw new Error(
          "La transferencia ya fue despachada: registra un retorno a origen en lugar de cancelar."
        );
      }
      const { error } = await supabase
        .from("transferencias" as any)
        .update({ estado: "cancelado", notas: motivo ?? null } as any)
        .eq("id", id)
        .in("estado", ["pendiente", "preparado"]);
      if (error) throw error;
      await addCommentIfAny(id, "solicitante", motivo ? `CANCELADA: ${motivo}` : "CANCELADA");
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["transferencias"] });
      qc.invalidateQueries({ queryKey: ["transferencias-pendientes-count"] });
      qc.invalidateQueries({ queryKey: ["disfraces-comprometidos"] });
      toast.success("Transferencia cancelada — unidades liberadas");
    },
    onError: (e: Error) => toast.error("Error: " + e.message),
  });
}

/**
 * R-T06 — Unidades comprometidas en una transferencia activa.
 * Devuelve un mapa disfraz_id -> { codigo, estado } para bloquear su uso
 * en otras operaciones (nueva transferencia, cambio manual de ubicación…).
 */
export function useDisfracesComprometidos() {
  return useQuery({
    queryKey: ["disfraces-comprometidos"],
    staleTime: 30000,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("transferencia_items" as any)
        .select("disfraz_id, transferencias!inner(id, codigo, estado)")
        .in("transferencias.estado", ESTADOS_ACTIVOS);
      if (error) throw error;
      const map: Record<string, { transferenciaId: string; codigo: string; estado: TransferenciaEstado }> = {};
      for (const r of (data ?? []) as any[]) {
        const t = r.transferencias;
        if (!t) continue;
        map[r.disfraz_id] = { transferenciaId: t.id, codigo: t.codigo, estado: t.estado };
      }
      return map;
    },
  });
}


export function useEliminarItem() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ itemId, transferenciaId }: { itemId: string; transferenciaId: string }) => {
      const { error } = await supabase
        .from("transferencia_items" as any)
        .delete()
        .eq("id", itemId);
      if (error) throw error;
      return { transferenciaId };
    },
    onSuccess: (r) => {
      qc.invalidateQueries({ queryKey: ["transferencia-items", r.transferenciaId] });
      qc.invalidateQueries({ queryKey: ["transferencias"] });
    },
  });
}

/** Reemplaza la observación del item (concatenar entradas con " | "). */
export function useActualizarObservacionItem() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({
      itemId,
      observacion,
      transferenciaId,
    }: {
      itemId: string;
      observacion: string | null;
      transferenciaId: string;
    }) => {
      const { error } = await supabase
        .from("transferencia_items" as any)
        .update({ observacion } as any)
        .eq("id", itemId);
      if (error) throw error;
      return { transferenciaId };
    },
    onSuccess: (r) => {
      qc.invalidateQueries({ queryKey: ["transferencia-items", r.transferenciaId] });
    },
    onError: (e: Error) => toast.error("Error: " + e.message),
  });
}

/** Carga piezas de todos los disfraces de una transferencia en una sola query. */
export function usePiezasDeTransferencia(disfrazIds: string[]) {
  return useQuery({
    queryKey: ["piezas-bulk", [...disfrazIds].sort().join(",")],
    enabled: disfrazIds.length > 0,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("piezas")
        .select("id, disfraz_id, nombre_pieza, estado_pieza, observaciones, orden")
        .in("disfraz_id", disfrazIds)
        .order("orden");
      if (error) throw error;
      const map: Record<string, any[]> = {};
      (data ?? []).forEach((p: any) => {
        (map[p.disfraz_id] ??= []).push(p);
      });
      return map;
    },
  });
}

/**
 * R-T12 — KPIs ligeros para la cabecera del módulo.
 * Solo usa columnas existentes; no depende del SQL pendiente.
 */
export function useTransferenciasKpis() {
  return useQuery({
    queryKey: ["transferencias-kpis"],
    staleTime: 30000,
    queryFn: async () => {
      const inicioHoy = new Date();
      inicioHoy.setHours(0, 0, 0, 0);

      const [cab, disc] = await Promise.all([
        supabase
          .from("transferencias" as any)
          .select("id, estado, fecha_recepcion")
          .neq("estado", "cancelado"),
        supabase
          .from("transferencia_items" as any)
          .select("transferencia_id, observacion, transferencias!inner(estado)")
          .not("observacion", "is", null)
          .neq("transferencias.estado", "cancelado"),
      ]);
      if (cab.error) throw cab.error;
      if (disc.error) throw disc.error;

      const rows = (cab.data ?? []) as any[];
      const conDiscrepancia = new Set(
        ((disc.data ?? []) as any[])
          .filter((r) => itemConDiscrepancia({ id: "", ubicacion_destino_final_id: null, observacion: r.observacion }))
          .map((r) => r.transferencia_id)
      );

      return {
        porPreparar: rows.filter((r) => r.estado === "pendiente").length,
        enTransito: rows.filter((r) => r.estado === "en_transito" || r.estado === "en_destino").length,
        conDiscrepancia: conDiscrepancia.size,
        recibidasHoy: rows.filter(
          (r) => r.estado === "recepcionado" && r.fecha_recepcion && new Date(r.fecha_recepcion) >= inicioHoy
        ).length,
      };
    },
  });
}
