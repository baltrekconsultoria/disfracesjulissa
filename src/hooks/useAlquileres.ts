import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { CREACION_TRANSACCIONAL_HABILITADA, usarCreacionTransaccional, mensajeRechazoPromocion, type PromocionSeleccionada } from "@/lib/comercial/contratoTransaccional";
import { toast } from "sonner";
import { type OrdenPrioridad } from "@/lib/prioridad";
import { esElegibleRecibi, trasladoPendiente } from "@/lib/recibi";
import { mensajeErrorPago } from "@/hooks/useAlquilerPagos";
import { rangoFechasLima } from "@/lib/fechas";
import { clasificarInspeccion } from "@/lib/devolucionAutomatizacion";


export type AlquilerEstado = "reservado" | "activo" | "devuelto" | "vencido" | "observado" | "perdido" | "anulado";

export type GarantiaTipo = "dni" | "brevete" | "pasaporte" | "efectivo" | "otro";
export const GARANTIA_TIPOS: GarantiaTipo[] = ["dni", "brevete", "pasaporte", "efectivo", "otro"];

export interface Alquiler {
  id: string;
  numero_contrato: string;
  disfraz_id: string;
  cliente_id: string;
  fecha_salida: string;
  fecha_devolucion_esperada: string | null;
  fecha_devolucion_real: string | null;
  fecha_recoge: string | null;
  fecha_devuelve: string | null;
  estado: AlquilerEstado;
  monto: number | null;
  total: number | null;
  a_cuenta: number | null;
  garantia: number | null;
  garantia_tipo: string | null;
  garantia_doc: string | null;
  garantia_titular_nombre: string | null;
  garantia_titular_relacion: string | null;
  garantia_titular_doc_tipo: string | null;
  garantia_titular_doc_numero: string | null;
  firma_recibi: string | null;
  firma_recibi_at: string | null;
  firma_recibi_by: string | null;
  recoge_nombre: string | null;
  recoge_doc_tipo: string | null;
  recoge_doc_numero: string | null;
  recoge_relacion: string | null;
  medio_pago: string | null;
  sede_recojo?: string | null;
  actividad: string | null;
  detalles: string | null;
  almacen_origen_id: string | null;
  almacen_destino_id: string | null;
  requiere_traslado: boolean;
  traslado_id: string | null;
  contrato_generado_at: string | null;
  notas: string | null;
  user_id: string;
  created_at: string;
  updated_at: string;
  disfraces?: { sku: string; nombre: string; ubicacion_id?: string | null; talla?: string | null; precio_alquiler?: number | null } | null;
  clientes?: { nombre: string; dni: string | null; telefono: string | null; direccion: string | null } | null;
  contratos?: {
    cliente_nombre_snapshot: string;
    cliente_dni_snapshot: string | null;
    cliente_telefono_snapshot: string | null;
    cliente_direccion_snapshot: string | null;
    cliente_acepta_datos_snapshot: boolean;
    cliente_acepta_datos_at_snapshot: string | null;
    snapshot_origen: string;
    snapshot_confianza: "ALTA" | "MEDIA" | "REQUIERE_REVISION";
    sellado_at: string | null;
  } | null;
  traslado?: { id: string; estado: string; fecha_limite: string | null; almacen_origen_id: string | null; almacen_destino_id: string | null } | null;
}

export interface AlquilerInsert {
  disfraz_id: string;
  cliente_id: string;
  fecha_recoge?: string | null;
  fecha_devuelve?: string | null;
  total?: number | null;
  a_cuenta?: number | null;
  garantia?: number | null;
  garantia_tipo?: string | null;
  garantia_doc?: string | null;
  garantia_titular_nombre?: string | null;
  garantia_titular_relacion?: string | null;
  garantia_titular_doc_tipo?: string | null;
  garantia_titular_doc_numero?: string | null;
  medio_pago?: string | null;
  sede_recojo?: string | null;
  actividad?: string | null;
  detalles?: string | null;
  almacen_origen_id?: string | null;
  almacen_destino_id?: string | null;
  requiere_traslado?: boolean;
  notas?: string | null;
  // Traslado options when requiere_traslado=true
  traslado?: {
    fecha_limite: string;
    prioridad?: "alta" | "media" | "baja";
    motivo?: string;
  };
}

export const ALQUILER_ESTADOS: { value: AlquilerEstado; label: string }[] = [
  { value: "activo", label: "Alquilado" },
  { value: "reservado", label: "Reservado" },
  { value: "devuelto", label: "Devuelto" },
  { value: "observado", label: "Observado" },
  { value: "perdido", label: "Perdido" },
  { value: "vencido", label: "Vencido" },
  { value: "anulado", label: "Cancelado" },
];

export interface AlquilerFetchParams {
  page: number;
  pageSize: number;
  estado?: AlquilerEstado | "";
  search?: string;
  categoria?: "vestuario" | "muñeco" | "";
  /**
   * Orden opcional; si se omite, se usa created_at descendente (histórico).
   * Cada criterio se aplica en orden; nullsFirst=false deja los nulos al final.
   */
  orderBy?: { column: string; ascending: boolean; nullsFirst?: boolean }[];
  /** Filtro de fechas: creados (created_at) o cerrados (fecha_devolucion_real). YYYY-MM-DD en Lima. */
  fechaTipo?: "creados" | "cerrados";
  fechaDesde?: string;
  fechaHasta?: string;
}

export interface PiezaInspeccion {
  id: string;
  estado: "ok" | "dañado";
  observacion?: string;
}

export async function fetchAlquileres(params: AlquilerFetchParams) {
    // If filtering by categoria, first get matching disfraz IDs
    // La categoría se filtra con una unión interna en la misma consulta.
    // No enviar listas de IDs: con miles de disfraces la URL supera el
    // límite del servidor (414) y la tabla queda vacía.
    // "Otros disfraces (a pedido)" se gestionan junto con Vestuario.
    const categorias: string[] | null = params.categoria
      ? params.categoria === "vestuario" ? ["vestuario", "otros"] : [params.categoria]
      : null;

    // Búsqueda server-side: resuelve coincidencias en disfraces y en la
    // identidad sellada del contrato, y las combina con el número de contrato.
    const term = (params.search ?? "").trim();
    let orFilter: string | null = null;
    if (term) {
      const like = term.replace(/[%,()]/g, " ");
      const [{ data: dMatch }, { data: cMatch }] = await Promise.all([
        supabase
          .from("disfraces")
          .select("id")
          .or(`sku.ilike.%${like}%,nombre.ilike.%${like}%`)
          .limit(500),
        supabase
          .from("contratos")
          .select("numero_contrato")
          .or(
            `cliente_nombre_snapshot.ilike.%${like}%,cliente_dni_snapshot.ilike.%${like}%`
          )
          .limit(500),
      ]);

      const clauses: string[] = [`numero_contrato.ilike.%${like}%`];
      // "297" debe encontrar "000297"
      if (/^\d{1,6}$/.test(term)) {
        clauses.push(`numero_contrato.eq.${term.padStart(6, "0")}`);
      }
      const dIds = (dMatch ?? []).map((d: any) => d.id);
      if (dIds.length) clauses.push(`disfraz_id.in.(${dIds.join(",")})`);
      const nums = (cMatch ?? []).map((c: any) => c.numero_contrato);
      if (nums.length) clauses.push(`numero_contrato.in.(${nums.join(",")})`);
      orFilter = clauses.join(",");
    }

    let query = supabase
      .from("alquileres")
      .select(`*, ${categorias ? "disfraces!inner(sku, nombre, categoria)" : "disfraces(sku, nombre)"}, contratos(cliente_nombre_snapshot, cliente_dni_snapshot, cliente_telefono_snapshot, cliente_direccion_snapshot, cliente_acepta_datos_snapshot, cliente_acepta_datos_at_snapshot, snapshot_origen, snapshot_confianza, sellado_at)`, { count: "exact" });

    if (params.estado) {
      query = query.eq("estado", params.estado);
    } else if (!term) {
      // Los contratos anulados solo se ven si se filtran explícitamente
      // o si el usuario está buscando algo concreto.
      query = query.neq("estado", "anulado");
    }

    if (orFilter) {
      query = query.or(orFilter);
    }

    if (categorias) {
      query = query.in("disfraces.categoria", categorias as any);
    }

    if (params.fechaDesde) {
      const r = rangoFechasLima(params.fechaDesde, params.fechaHasta || params.fechaDesde);
      if (r) {
        const col = params.fechaTipo === "cerrados" ? "fecha_devolucion_real" : "created_at";
        query = query.gte(col, r.desde).lt(col, r.hastaExclusivo);
      }
    }


    const from = params.page * params.pageSize;
    const to = from + params.pageSize - 1;

    if (params.orderBy && params.orderBy.length > 0) {
      params.orderBy.forEach((o) => {
        query = query.order(o.column, { ascending: o.ascending, nullsFirst: o.nullsFirst ?? false });
      });
    } else {
      query = query.order("created_at", { ascending: false });
    }

    const { data, error, count } = await query.range(from, to);

    if (error) throw error;

    // Fetch linked traslados in a second query (avoids FK embed ambiguity)
    const rows = (data ?? []) as any[];
    const trasladoIds = Array.from(
      new Set(rows.map((r) => r.traslado_id).filter(Boolean))
    ) as string[];
    let trMap: Record<string, any> = {};
    if (trasladoIds.length > 0) {
      const { data: trs } = await supabase
        .from("traslados")
        .select("id, estado, fecha_limite, almacen_origen_id, almacen_destino_id")
        .in("id", trasladoIds);
      (trs ?? []).forEach((t: any) => (trMap[t.id] = t));
    }
    const enriched = rows.map((r) => ({ ...r, traslado: r.traslado_id ? trMap[r.traslado_id] ?? null : null }));

    return { data: enriched as unknown as Alquiler[], count: count ?? 0 };
}

export function useAlquileres(params: AlquilerFetchParams) {
  return useQuery({
    queryKey: ["alquileres", params],
    queryFn: () => fetchAlquileres(params),
    placeholderData: (prev) => prev,
  });
}

export function useAlquiler(id: string | null) {
  return useQuery({
    queryKey: ["alquiler", id],
    enabled: !!id,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("alquileres")
        .select(
          "*, disfraces(sku, nombre, talla, ubicacion_id, precio_alquiler), clientes(nombre, dni, telefono, direccion, acepta_datos_personales), contratos(cliente_nombre_snapshot, cliente_dni_snapshot, cliente_telefono_snapshot, cliente_direccion_snapshot, cliente_acepta_datos_snapshot, cliente_acepta_datos_at_snapshot, snapshot_origen, snapshot_confianza, sellado_at)"
        )
        .eq("id", id!)
        .single();
      if (error) throw error;

      // Fetch linked traslado separately to avoid FK embed ambiguity
      let traslado: any = null;
      if ((data as any)?.traslado_id) {
        const { data: tr } = await supabase
          .from("traslados")
          .select("id, estado, fecha_limite, almacen_origen_id, almacen_destino_id")
          .eq("id", (data as any).traslado_id)
          .maybeSingle();
        traslado = tr;
      }

      // Todos los disfraces que comparten el mismo número de contrato
      const { data: items } = await supabase
        .from("alquileres")
        .select("id, estado, total, a_cuenta, requiere_traslado, detalles, disfraces(sku, nombre, talla, precio_alquiler)")
        .eq("numero_contrato", (data as any).numero_contrato)
        .order("created_at", { ascending: true });

      return { ...(data as any), traslado, items: (items ?? []) as any[] } as any;



    },
  });
}

export function useCreateAlquiler() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (alquiler: AlquilerInsert) => {
      const requiereTraslado = alquiler.requiere_traslado === true;
      const estadoInicial = requiereTraslado ? "reservado" : "activo";

      // 1. Insert alquiler — contrato NO se sella en la creación.
      // El disfraz quedará en 'reservado' por trigger; pasará a 'alquilado'
      // recién cuando se imprima el contrato por primera vez.
      const { traslado, ...payload } = alquiler;
      const insertPayload: any = { ...payload, estado: estadoInicial };
      const { data: created, error } = await supabase
        .from("alquileres")
        .insert(insertPayload)
        .select()
        .single();
      if (error) throw error;

      if (error) throw error;

      // 2. If requires traslado → create traslados record + link
      if (requiereTraslado && traslado && alquiler.almacen_origen_id && alquiler.almacen_destino_id) {
        const { data: auth } = await supabase.auth.getUser();
        const { data: tr, error: trErr } = await supabase
          .from("traslados")
          .insert({
            disfraz_id: alquiler.disfraz_id,
            alquiler_id: created.id,
            almacen_origen_id: alquiler.almacen_origen_id,
            almacen_destino_id: alquiler.almacen_destino_id,
            fecha_limite: traslado.fecha_limite,
            prioridad: traslado.prioridad ?? "alta",
            motivo: traslado.motivo ?? `Contrato ${created.numero_contrato}`,
            solicitado_por: auth.user?.id,
          } as any)
          .select()
          .single();
        if (trErr) throw trErr;

        await supabase.from("alquileres").update({ traslado_id: tr.id } as any).eq("id", created.id);
      } else {
        // 3. Direct rental → movement of salida
        await supabase.from("movimientos").insert({
          disfraz_id: alquiler.disfraz_id,
          tipo: "salida",
          motivo: `Contrato N° ${created.numero_contrato}`,
        } as any);
      }

      return created as Alquiler;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["alquileres"] });
      qc.invalidateQueries({ queryKey: ["disfraces"] });
      qc.invalidateQueries({ queryKey: ["movimientos"] });
      qc.invalidateQueries({ queryKey: ["traslados"] });
      qc.invalidateQueries({ queryKey: ["traslados-pendientes-count"] });
      toast.success("Contrato generado");
    },
    onError: (e: Error) => toast.error("Error: " + e.message),
  });
}

// ============ Multi-disfraz: 1 contrato compartiendo numero_contrato ============
export interface AlquilerGrupoItem {
  disfraz_id: string;
  almacen_origen_id: string | null;
  requiere_traslado: boolean;
  /** Solo si requiere_traslado=true */
  traslado?: { fecha_limite: string; prioridad?: "alta" | "media" | "baja"; motivo?: string };
}

export interface AlquilerGrupoInsert {
  items: AlquilerGrupoItem[];
  cliente_id: string;
  almacen_destino_id: string | null;
  fecha_recoge?: string | null;
  fecha_devuelve?: string | null;
  total?: number | null;
  a_cuenta?: number | null;
  garantia?: number | null;
  garantia_tipo?: string | null;
  garantia_doc?: string | null;
  garantia_titular_nombre?: string | null;
  garantia_titular_relacion?: string | null;
  garantia_titular_doc_tipo?: string | null;
  garantia_titular_doc_numero?: string | null;
  medio_pago?: string | null;
  sede_recojo?: string | null;
  detalles?: string | null;
  notas?: string | null;
  /** Lead YA EXISTENTE de Kommo al que debe vincularse TODO el contrato (opcional). */
  kommo_lead_id?: number | null;
  /** Comercial V4: clave de idempotencia y promoción elegida (solo con creación transaccional). */
  clave?: string;
  promocion?: PromocionSeleccionada | null;
}

/**
 * Campos comunes a todas las filas del contrato. Exportado para poder verificar
 * en tests que el vínculo con Kommo se replica en cada disfraz del mismo contrato.
 */
export function buildGrupoCommon(payload: AlquilerGrupoInsert): Record<string, unknown> {
  const leadId = Number(payload.kommo_lead_id);
  return {
    cliente_id: payload.cliente_id,
    almacen_destino_id: payload.almacen_destino_id,
    fecha_recoge: payload.fecha_recoge ?? null,
    fecha_devuelve: payload.fecha_devuelve ?? null,
    total: payload.total ?? null,
    a_cuenta: payload.a_cuenta ?? null,
    garantia: payload.garantia ?? null,
    garantia_tipo: payload.garantia_tipo ?? null,
    garantia_doc: payload.garantia_doc ?? null,
    garantia_titular_nombre: payload.garantia_titular_nombre ?? null,
    garantia_titular_relacion: payload.garantia_titular_relacion ?? null,
    garantia_titular_doc_tipo: payload.garantia_titular_doc_tipo ?? null,
    garantia_titular_doc_numero: payload.garantia_titular_doc_numero ?? null,
    medio_pago: payload.medio_pago ?? null,
    sede_recojo: payload.sede_recojo ?? null,
    detalles: payload.detalles ?? null,
    notas: payload.notas ?? null,
    kommo_lead_id: Number.isSafeInteger(leadId) && leadId > 0 ? leadId : null,
  };
}

/** Crea N alquileres compartiendo numero_contrato; cada disfraz que requiere traslado obtiene su propio registro en traslados. */
export function useCreateAlquilerGrupo() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (payload: AlquilerGrupoInsert) => {
      if (!payload.items.length) throw new Error("Debes incluir al menos un disfraz");
      if (payload.promocion && !CREACION_TRANSACCIONAL_HABILITADA) throw new Error("Las promociones aún no están habilitadas en contratos");
      if (usarCreacionTransaccional(payload.promocion)) {
        // Una sola transacción en el servidor: filas, traslados, movimientos, pago inicial y beneficio.
        const { items, clave, promocion, ...resto } = payload;
        const { data, error } = await (supabase.rpc as any)("crear_contrato_transaccional", {
          p_clave: clave ?? crypto.randomUUID(),
          p_payload: { ...buildGrupoCommon(resto as AlquilerGrupoInsert), items },
          p_promocion: promocion ? { id: promocion.id, version: promocion.version, importe_original: promocion.importe_original, descuento: promocion.descuento } : null,
        });
        if (error) throw new Error(mensajeRechazoPromocion(error) ?? error.message);
        const { data: rows, error: rowsErr } = await supabase.from("alquileres").select("*").in("id", data.ids);
        if (rowsErr) throw rowsErr;
        return { numero_contrato: data.numero_contrato as string, rows: (rows ?? []) as Alquiler[], failures: [] as { disfraz_id: string; error: string }[], importe_original: data.importe_original as number, descuento: data.descuento as number };
      }
      const { data: auth } = await supabase.auth.getUser();
      const uid = auth.user?.id ?? null;

      const baseCommon: any = buildGrupoCommon(payload);


      // 1. Insertar primer alquiler — la DB asigna numero_contrato vía default
      const first = payload.items[0];
      const firstEstado = first.requiere_traslado ? "reservado" : "activo";
      const { data: firstRow, error: firstErr } = await supabase
        .from("alquileres")
        .insert({
          ...baseCommon,
          disfraz_id: first.disfraz_id,
          almacen_origen_id: first.almacen_origen_id,
          requiere_traslado: first.requiere_traslado,
          estado: firstEstado,
        })
        .select()
        .single();
      if (firstErr) throw firstErr;

      const numeroContrato = (firstRow as any).numero_contrato as string;
      const created: any[] = [firstRow];
      const createdIds: string[] = [firstRow.id];
      const failures: { disfraz_id: string; error: string }[] = [];

      // 2. Insertar el resto compartiendo numero_contrato
      for (let i = 1; i < payload.items.length; i++) {
        const it = payload.items[i];
        const estado = it.requiere_traslado ? "reservado" : "activo";
        const { data: row, error } = await supabase
          .from("alquileres")
          .insert({
            ...baseCommon,
            disfraz_id: it.disfraz_id,
            almacen_origen_id: it.almacen_origen_id,
            requiere_traslado: it.requiere_traslado,
            estado,
            numero_contrato: numeroContrato,
          })
          .select()
          .single();
        if (error) {
          failures.push({ disfraz_id: it.disfraz_id, error: error.message });
          continue;
        }
        created.push(row);
        createdIds.push(row.id);
      }

      // 3. Para cada item creado con traslado → crear traslado + linkear
      for (const row of created) {
        const it = payload.items.find((x) => x.disfraz_id === row.disfraz_id);
        if (!it) continue;
        if (it.requiere_traslado && it.traslado && it.almacen_origen_id && payload.almacen_destino_id) {
          const { data: tr, error: trErr } = await supabase
            .from("traslados")
            .insert({
              disfraz_id: it.disfraz_id,
              alquiler_id: row.id,
              almacen_origen_id: it.almacen_origen_id,
              almacen_destino_id: payload.almacen_destino_id,
              fecha_limite: it.traslado.fecha_limite,
              prioridad: it.traslado.prioridad ?? "alta",
              motivo: it.traslado.motivo ?? `Contrato ${numeroContrato}`,
              solicitado_por: uid,
            } as any)
            .select()
            .single();
          if (!trErr && tr) {
            await supabase.from("alquileres").update({ traslado_id: tr.id } as any).eq("id", row.id);
          }
        } else {
          await supabase.from("movimientos").insert({
            disfraz_id: it.disfraz_id,
            tipo: "salida",
            motivo: `Contrato N° ${numeroContrato}`,
          } as any);
        }
      }

      // 4. Pago inicial del contrato (lo que el cliente deja al reservar)
      const montoInicial = Number(payload.a_cuenta ?? 0);
      if (montoInicial > 0) {
        const { error: pagoErr } = await supabase.from("alquiler_pagos").insert({
          numero_contrato: numeroContrato,
          monto: montoInicial,
          medio_pago: payload.medio_pago ?? null,
          nota: "PAGO INICIAL AL GENERAR EL CONTRATO",
          registrado_por: uid,
        } as any);
        if (pagoErr) {
          toast.error(
            `Contrato N° ${numeroContrato}: el adelanto no se pudo registrar. ${mensajeErrorPago(pagoErr)}`,
            { duration: 12000 }
          );
        }
      }

      return { numero_contrato: numeroContrato, rows: created as Alquiler[], failures, importe_original: null as number | null, descuento: null as number | null };
    },
    onSuccess: (res) => {
      qc.invalidateQueries({ queryKey: ["alquileres"] });
      qc.invalidateQueries({ queryKey: ["disfraces"] });
      qc.invalidateQueries({ queryKey: ["movimientos"] });
      qc.invalidateQueries({ queryKey: ["traslados"] });
      qc.invalidateQueries({ queryKey: ["traslados-pendientes-count"] });
      if (res.failures.length === 0) {
        toast.success(`Contrato N° ${res.numero_contrato} generado (${res.rows.length} disfraz${res.rows.length === 1 ? "" : "es"})`);
      } else {
        toast.warning(
          `Contrato N° ${res.numero_contrato}: ${res.rows.length} OK · ${res.failures.length} fallaron. Causa: ${res.failures[0].error}`,
          { duration: 10000 }
        );
      }
    },
    onError: (e: Error) => toast.error("Error: " + e.message),
  });
}

export function useDevolucionAlquiler() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({
      id,
      disfrazId,
      fechaDevolucionReal,
      comentarios,
      piezasInspeccion,
      cobroAdicional,
      prioridad,
      tieneIncidencias = false,
      observacionIncidencia,
    }: {
      id: string;
      disfrazId: string;
      fechaDevolucionReal?: string;
      comentarios?: string;
      piezasInspeccion?: PiezaInspeccion[];
      cobroAdicional?: number | null;
      prioridad?: OrdenPrioridad;
      tieneIncidencias?: boolean;
      observacionIncidencia?: string;
    }) => {
      // La recepción contractual vive en una RPC: conserva estado, piezas,
      // movimientos y lavandería dentro de una misma transacción y evalúa el
      // outbox bajo bloqueo del contrato. No hacer aquí escrituras parciales.
      const hayDanos = piezasInspeccion?.some((p) => p.estado === "dañado") ?? false;
      const observacionDanio = piezasInspeccion
        ?.filter((p) => p.estado === "dañado")
        .map((p) => p.observacion?.trim() || "Daño registrado")
        .join("; ") || null;
      const incidenciaReal = clasificarInspeccion(hayDanos, tieneIncidencias).tieneIncidencias;
      const { data, error } = await supabase.rpc("registrar_devolucion_con_inspeccion" as any, {
        p_alquiler_id: id,
        p_recibido_fisicamente_at: fechaDevolucionReal || new Date().toISOString(),
        p_comentarios: comentarios?.trim() || null,
        p_piezas: (piezasInspeccion ?? []).map((p) => ({ id: p.id, estado: p.estado, observacion: p.observacion || null })),
        p_tiene_incidencias: incidenciaReal,
        p_observacion_incidencia: observacionDanio || observacionIncidencia?.trim() || null,
        p_cobro_adicional: cobroAdicional ?? null,
        p_prioridad: prioridad || (hayDanos ? "alta" : "media"),
      } as any);
      if (error) throw error;
      return data as any;
    },
    onSuccess: (res: any) => {
      qc.invalidateQueries({ queryKey: ["alquileres"] });
      qc.invalidateQueries({ queryKey: ["alquiler-activo-busqueda"] });
      qc.invalidateQueries({ queryKey: ["disfraces"] });
      qc.invalidateQueries({ queryKey: ["movimientos"] });
      qc.invalidateQueries({ queryKey: ["piezas"] });
      qc.invalidateQueries({ queryKey: ["lavanderia"] });
      if (res?.skipped) {
        toast.info("Este alquiler ya estaba recibido");
      } else {
        toast.success("Devolución registrada");
      }
    },
    onError: (e: Error) => toast.error("Error: " + e.message),
  });
}

/**
 * Ingreso de un disfraz SIN contrato asociado (no genera ningún alquiler).
 * Registra inspección de piezas, movimiento de entrada y envío a lavandería.
 */
export function useIngresoSinContrato() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({
      disfrazId,
      comentarios,
      piezasInspeccion,
      prioridad,
    }: {
      disfrazId: string;
      comentarios?: string;
      piezasInspeccion?: PiezaInspeccion[];
      prioridad?: OrdenPrioridad;
    }) => {
      const hayDanos = piezasInspeccion?.some((p) => p.estado === "dañado") ?? false;

      let notasFinales = comentarios || "";
      if (hayDanos && piezasInspeccion) {
        const dañadas = piezasInspeccion
          .filter((p) => p.estado === "dañado")
          .map((p) => `• ${p.observacion || "Dañado"}`)
          .join("\n");
        notasFinales += (notasFinales ? "\n" : "") + "DAÑOS:\n" + dañadas;
      }

      if (piezasInspeccion && piezasInspeccion.length > 0) {
        for (const pieza of piezasInspeccion) {
          await supabase
            .from("piezas")
            .update({
              estado_pieza: pieza.estado === "dañado" ? "dañado" : "ok",
              observaciones: pieza.observacion || null,
            } as any)
            .eq("id", pieza.id);
        }
      }

      // Estado operativo del disfraz (nunca toca contratos)
      await supabase
        .from("disfraces")
        .update({ estado_alquiler: hayDanos ? "observado" : "devuelto" } as any)
        .eq("id", disfrazId);

      await supabase.from("movimientos").insert({
        disfraz_id: disfrazId,
        tipo: "entrada",
        motivo: `Ingreso sin contrato${hayDanos ? " (con daños)" : ""}${comentarios ? ` — ${comentarios}` : ""}`,
      } as any);

      // Lavandería: reutilizar orden abierta si ya existe
      const { data: lavExistente } = await supabase
        .from("ordenes_lavanderia")
        .select("id")
        .eq("disfraz_id", disfrazId)
        .in("estado", ["pendiente", "en_proceso"])
        .limit(1);

      if (lavExistente && lavExistente.length > 0) {
        return { reused: true } as any;
      }

      await supabase.from("ordenes_lavanderia").insert({
        disfraz_id: disfrazId,
        estado: "pendiente",
        prioridad: prioridad || (hayDanos ? "alta" : "media"),
        comentarios_recepcion: notasFinales || null,
        origen: "recepcion_sin_contrato",
      } as any);

      await supabase.from("movimientos").insert({
        disfraz_id: disfrazId,
        tipo: "envio_lavanderia",
        motivo: "Auto desde ingreso sin contrato",
      } as any);

      return { reused: false } as any;
    },
    onSuccess: (res: any) => {
      qc.invalidateQueries({ queryKey: ["disfraces"] });
      qc.invalidateQueries({ queryKey: ["movimientos"] });
      qc.invalidateQueries({ queryKey: ["piezas"] });
      qc.invalidateQueries({ queryKey: ["lavanderia"] });
      qc.invalidateQueries({ queryKey: ["alquiler-activo-busqueda"] });
      if (res?.reused) {
        toast.info("Ingreso registrado — ya existía una orden de lavandería abierta");
      } else {
        toast.success("Ingreso registrado y enviado a lavandería");
      }
    },
    onError: (e: Error) => toast.error("Error: " + e.message),
  });
}

export interface GenerarContratoPayload {
  id: string;
  fecha_recoge?: string | null;
  fecha_devuelve?: string | null;
  total?: number | null;
  a_cuenta?: number | null;
  garantia?: number | null;
  garantia_tipo?: string | null;
  garantia_doc?: string | null;
  garantia_titular_nombre?: string | null;
  garantia_titular_relacion?: string | null;
  garantia_titular_doc_tipo?: string | null;
  garantia_titular_doc_numero?: string | null;
  medio_pago?: string | null;
  sede_recojo?: string | null;
  actividad?: string | null;
  detalles?: string | null;
  notas?: string | null;
  /** PNG data URL with the client's hand-drawn signature. */
  firma_cliente?: string | null;
  /** When true, do not overwrite contrato_generado_at (edit mode for already-sealed contracts). */
  keep_timestamp?: boolean;
  cliente?: {
    id: string;
    nombre?: string;
    dni?: string | null;
    telefono?: string | null;
    direccion?: string | null;
  };
}

export function useGenerarContrato() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (p: GenerarContratoPayload) => {
      if (p.cliente?.id && !p.keep_timestamp) {
        const { id: cid, ...c } = p.cliente;
        const cleaned: any = {};
        Object.entries(c).forEach(([k, v]) => {
          if (v !== undefined) cleaned[k] = typeof v === "string" ? v.toUpperCase() : v;
        });
        if (Object.keys(cleaned).length > 0) {
          const { error: cErr } = await supabase.from("clientes").update(cleaned).eq("id", cid);
          if (cErr) throw cErr;
        }
      }

      const update: any = {};
      if (!p.keep_timestamp) update.contrato_generado_at = new Date().toISOString();
      const fields: (keyof GenerarContratoPayload)[] = [
        "fecha_recoge", "fecha_devuelve", "total", "a_cuenta", "garantia",
        "garantia_tipo", "garantia_doc",
        "garantia_titular_nombre", "garantia_titular_relacion",
        "garantia_titular_doc_tipo", "garantia_titular_doc_numero",
        "medio_pago", "sede_recojo", "actividad", "detalles", "notas",
      ];
      fields.forEach((f) => {
        if (p[f] !== undefined) update[f] = p[f];
      });

      if (p.firma_cliente !== undefined) {
        update.firma_cliente = p.firma_cliente;
        update.firma_cliente_at = new Date().toISOString();
        const { data: auth } = await supabase.auth.getUser();
        update.firma_cliente_by = auth.user?.id ?? null;
      }

      const { data, error } = await supabase
        .from("alquileres")
        .update(update)
        .eq("id", p.id)
        .select("*, disfraces(sku, nombre, talla, precio_alquiler), clientes(nombre, dni, telefono, direccion, acepta_datos_personales), contratos(cliente_nombre_snapshot, cliente_dni_snapshot, cliente_telefono_snapshot, cliente_direccion_snapshot, cliente_acepta_datos_snapshot, cliente_acepta_datos_at_snapshot, snapshot_origen, snapshot_confianza, sellado_at)")
        .single();
      if (error) throw error;

      // Reconciliación de pagos: si el operador ajustó "a cuenta" en el contrato,
      // la diferencia se registra como un pago para que el historial cuadre.
      if (p.a_cuenta !== undefined) {
        const numero = (data as any)?.numero_contrato as string | undefined;
        const objetivo = Number(p.a_cuenta ?? 0);
        if (numero) {
          const { data: pagos } = await supabase
            .from("alquiler_pagos")
            .select("monto")
            .eq("numero_contrato", numero)
            .is("anulado_at", null);
          const actual = (pagos ?? []).reduce((acc: number, r: any) => acc + Number(r.monto ?? 0), 0);
          const diff = Math.round((objetivo - actual) * 100) / 100;
          if (diff > 0) {
            const { data: auth } = await supabase.auth.getUser();
            const { error: pagoErr } = await supabase.from("alquiler_pagos").insert({
              numero_contrato: numero,
              monto: diff,
              medio_pago: p.medio_pago ?? null,
              nota: "PAGO REGISTRADO DESDE EL CONTRATO",
              registrado_por: auth.user?.id ?? null,
            } as any);
            if (pagoErr) {
              toast.error(
                `El pago de S/ ${diff.toFixed(2)} no se pudo registrar. ${mensajeErrorPago(pagoErr)}`,
                { duration: 12000 }
              );
            }
          }
        }
      }

      return data as any;
    },
    onSuccess: (_d, vars) => {
      qc.invalidateQueries({ queryKey: ["alquileres"] });
      qc.invalidateQueries({ queryKey: ["alquiler", vars.id] });
      qc.invalidateQueries({ queryKey: ["alquiler-pagos"] });
      qc.invalidateQueries({ queryKey: ["clientes"] });
      qc.invalidateQueries({ queryKey: ["disfraces"] });
      qc.invalidateQueries({ queryKey: ["disfraz"] });
      toast.success(vars.keep_timestamp ? "Contrato actualizado" : "Contrato generado");
    },

    onError: (e: Error) => toast.error("Error: " + e.message),
  });
}

// ============ Firma RECIBÍ (entrega del disfraz al cliente o quien recoge) ============
export interface FirmarRecibiPayload {
  id: string;
  firma_recibi: string;
  recoge_nombre?: string | null;
  recoge_doc_tipo?: string | null;
  recoge_doc_numero?: string | null;
  recoge_relacion?: string | null;
  garantia_titular_nombre?: string | null;
  garantia_titular_relacion?: string | null;
  garantia_titular_doc_tipo?: string | null;
  garantia_titular_doc_numero?: string | null;
  /** Si se envía, sobrescribe garantia_doc para que el PDF reimpreso quede consistente. */
  garantia_doc?: string | null;
  /** Tipo(s) de garantía recibida en la entrega (CSV: dni,efectivo, etc.) */
  garantia_tipo?: string | null;
  /** Monto en efectivo si dejó efectivo como garantía */
  garantia?: number | null;
  /** Permite entregar aunque el traslado interno no esté recepcionado (confirmado por el operador). */
  forzar_traslado_pendiente?: boolean;
}

export function useFirmarRecibi() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (p: FirmarRecibiPayload) => {
      const { data: auth } = await supabase.auth.getUser();
      const uid = auth.user?.id ?? null;
      const now = new Date().toISOString();

      const update: any = {
        firma_recibi: p.firma_recibi,
        firma_recibi_at: now,
        firma_recibi_by: uid,
        recoge_nombre: p.recoge_nombre ? p.recoge_nombre.toUpperCase() : null,
        recoge_doc_tipo: p.recoge_doc_tipo ?? null,
        recoge_doc_numero: p.recoge_doc_numero ?? null,
        recoge_relacion: p.recoge_relacion ? p.recoge_relacion.toUpperCase() : null,
        garantia_titular_nombre: p.garantia_titular_nombre ? p.garantia_titular_nombre.toUpperCase() : null,
        garantia_titular_relacion: p.garantia_titular_relacion ? p.garantia_titular_relacion.toUpperCase() : null,
        garantia_titular_doc_tipo: p.garantia_titular_doc_tipo ?? null,
        garantia_titular_doc_numero: p.garantia_titular_doc_numero ? p.garantia_titular_doc_numero.toUpperCase() : null,
      };
      if (p.garantia_doc !== undefined) {
        update.garantia_doc = p.garantia_doc ? p.garantia_doc.toUpperCase() : null;
      }
      if (p.garantia_tipo !== undefined) {
        update.garantia_tipo = p.garantia_tipo ?? null;
      }
      if (p.garantia !== undefined) {
        update.garantia = p.garantia ?? null;
      }

      // 1. Cargar fila base para conocer numero_contrato
      const { data: base, error: baseErr } = await supabase
        .from("alquileres")
        .select("id, numero_contrato")
        .eq("id", p.id)
        .single();
      if (baseErr) throw baseErr;
      const numeroContrato = (base as any).numero_contrato as string;

      // 2. Cargar todos los hermanos del contrato y filtrar elegibles
      const { data: hermanos, error: hermErr } = await supabase
        .from("alquileres")
        .select("id, disfraz_id, estado, requiere_traslado, firma_recibi, notas, traslados!traslados_alquiler_id_fkey(estado)")
        .eq("numero_contrato", numeroContrato);
      if (hermErr) throw hermErr;

      const yaFirmadas = (hermanos ?? []).filter((r: any) => r.firma_recibi).length;
      const elegibles = (hermanos ?? []).filter((r: any) =>
        esElegibleRecibi(r, p.forzar_traslado_pendiente === true)
      );

      const bloqueados = (hermanos ?? []).length - elegibles.length - yaFirmadas;
      const forzados = elegibles.filter(trasladoPendiente);
      const ids = elegibles.map((r: any) => r.id);
      if (ids.length === 0) {
        throw new Error("No hay disfraces elegibles para firmar RECIBÍ en este contrato");
      }

      // 3. Update grupal
      const { error: updErr } = await supabase
        .from("alquileres")
        .update(update)
        .in("id", ids);
      if (updErr) throw updErr;

      // 3b. Constancia en notas internas si se entregó con traslado pendiente
      if (forzados.length > 0) {
        const sello = `Entrega con traslado pendiente — confirmada por el operador el ${new Date().toLocaleString("es-PE", { timeZone: "America/Lima" })}`;
        for (const r of forzados) {
          const notas = [(r as any).notas, sello].filter(Boolean).join("\n");
          await supabase.from("alquileres").update({ notas } as any).eq("id", (r as any).id);
        }
      }

      // 4. Movimiento de salida por cada disfraz entregado (anti-duplicado)
      for (const r of elegibles) {
        const { data: existing } = await supabase
          .from("movimientos")
          .select("id")
          .eq("disfraz_id", (r as any).disfraz_id)
          .eq("tipo", "salida")
          .ilike("motivo", `%${numeroContrato}%`)
          .limit(1);
        if (!existing || existing.length === 0) {
          await supabase.from("movimientos").insert({
            disfraz_id: (r as any).disfraz_id,
            tipo: "salida",
            motivo: `Entrega RECIBÍ — Contrato N° ${numeroContrato}`,
          } as any);
        }
      }

      // 5. Devolver fila representativa
      const { data: row, error: rowErr } = await supabase
        .from("alquileres")
        .select("*, disfraces(sku, nombre, talla), contratos(cliente_nombre_snapshot, cliente_dni_snapshot, cliente_telefono_snapshot, cliente_direccion_snapshot, cliente_acepta_datos_snapshot, cliente_acepta_datos_at_snapshot, snapshot_origen, snapshot_confianza, sellado_at)")
        .eq("id", p.id)
        .single();
      if (rowErr) throw rowErr;

      return { ...(row as any), _firmadas: ids.length, _bloqueados: bloqueados } as any;
    },
    onSuccess: (res: any, vars) => {
      qc.invalidateQueries({ queryKey: ["alquileres"] });
      qc.invalidateQueries({ queryKey: ["alquiler", vars.id] });
      qc.invalidateQueries({ queryKey: ["disfraces"] });
      qc.invalidateQueries({ queryKey: ["movimientos"] });
      const n = res._firmadas ?? 1;
      toast.success(`Entrega registrada (RECIBÍ firmado — ${n} disfraz${n === 1 ? "" : "es"})`);
      if ((res._bloqueados ?? 0) > 0) {
        toast.warning(`${res._bloqueados} disfraz(es) del contrato siguen pendientes (traslado no recepcionado)`);
      }
    },
    onError: (e: Error) => toast.error("Error: " + e.message),
  });
}

// ============ Cancelación de contrato (estado interno `anulado`, UI "Cancelado") ============
export interface CancelarContratoPayload {
  numero_contrato: string;
  motivo: string;
  /** Sólo para invalidar el detalle abierto. */
  alquilerId?: string | null;
}

/**
 * Cancela TODO el contrato de forma atómica vía RPC `cancelar_alquiler_contrato`.
 * La revalidación real (estados, RECIBÍ, traslados y permisos) ocurre dentro de la transacción.
 */
export function useCancelarContrato() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (p: CancelarContratoPayload) => {
      const { data, error } = await (supabase as any).rpc("cancelar_alquiler_contrato", {
        _numero_contrato: p.numero_contrato,
        _motivo: p.motivo,
      });
      if (error) throw error;
      return data as { numero_contrato: string; canceladas: number; traslados_cancelados: number };
    },
    onSuccess: (res, vars) => {
      qc.invalidateQueries({ queryKey: ["alquileres"] });
      if (vars.alquilerId) qc.invalidateQueries({ queryKey: ["alquiler", vars.alquilerId] });
      qc.invalidateQueries({ queryKey: ["alquiler"] });
      qc.invalidateQueries({ queryKey: ["disfraces"] });
      qc.invalidateQueries({ queryKey: ["traslados"] });
      qc.invalidateQueries({ queryKey: ["traslados-pendientes-count"] });
      const n = res?.canceladas ?? 1;
      toast.success(
        `Contrato N° ${vars.numero_contrato} cancelado (${n} disfraz${n === 1 ? "" : "es"} liberado${n === 1 ? "" : "s"})`
      );
      if ((res?.traslados_cancelados ?? 0) > 0) {
        toast.info(`${res.traslados_cancelados} traslado(s) interno(s) también fueron cancelados`);
      }
    },
    onError: (e: Error) => toast.error("No se pudo cancelar: " + e.message),
  });
}
