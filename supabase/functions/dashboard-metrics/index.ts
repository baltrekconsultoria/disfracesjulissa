import { createClient } from "https://esm.sh/@supabase/supabase-js@2.57.4";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type",
};

interface MetricsResponse {
  range: { from: string; to: string };
  usuarios_activos: { hoy: number; semana: number; mes: number };
  ultimo_ingreso: Array<{
    user_id: string;
    nombre: string;
    last_sign_in_at: string | null;
    dias_desde_ultimo: number | null;
  }>;
  actividad_por_usuario: Array<{ nombre: string; total: number }>;
  top_usuarios: Array<{ nombre: string; total: number }>;
  actividad_por_modulo: Array<{ modulo: string; total: number }>;
  volumen: {
    altas: number;
    bajas: number;
    movimientos: number;
    alquileres: number;
    devoluciones: number;
    ordenes_lavanderia: number;
    ordenes_taller: number;
  };
  hoy: {
    altas: number;
    bajas: number;
    movimientos: number;
  };
  serie_actividad: Array<{ fecha: string; total: number }>;
  serie_altas: Array<{ fecha: string; total: number }>;
  serie_bajas: Array<{ fecha: string; total: number }>;
  serie_movimientos: Array<{ fecha: string; total: number }>;
}

const MODULOS = [
  "disfraces",
  "movimientos",
  "alquileres",
  "ordenes_lavanderia",
  "ordenes_taller",
  "ubicaciones",
  "piezas",
  "clientes",
];

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }

  try {
    const authHeader = req.headers.get("Authorization");
    if (!authHeader?.startsWith("Bearer ")) {
      return new Response(JSON.stringify({ error: "Unauthorized" }), {
        status: 401,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
    const SERVICE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
    const ANON_KEY = Deno.env.get("SUPABASE_ANON_KEY")!;

    const userClient = createClient(SUPABASE_URL, ANON_KEY, {
      global: { headers: { Authorization: authHeader } },
    });
    const token = authHeader.replace("Bearer ", "");
    const { data: claims, error: claimsErr } = await userClient.auth.getClaims(token);
    if (claimsErr || !claims?.claims) {
      return new Response(JSON.stringify({ error: "Unauthorized" }), {
        status: 401,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }
    const userId = claims.claims.sub as string;

    const admin = createClient(SUPABASE_URL, SERVICE_KEY);

    // Verificar rol admin
    const { data: roleRow } = await admin
      .from("user_roles")
      .select("role")
      .eq("user_id", userId)
      .eq("role", "admin")
      .maybeSingle();
    if (!roleRow) {
      return new Response(JSON.stringify({ error: "Forbidden" }), {
        status: 403,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const url = new URL(req.url);
    const fromParam = url.searchParams.get("from");
    const toParam = url.searchParams.get("to");

    const to = toParam ? new Date(toParam) : new Date();
    const from = fromParam
      ? new Date(fromParam)
      : new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);
    const fromIso = from.toISOString();
    const toIso = to.toISOString();

    const now = new Date();
    const startToday = new Date(now);
    startToday.setHours(0, 0, 0, 0);
    const startWeek = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);
    const startMonth = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000);

    // ---- Perfiles para nombres ----
    const { data: profiles } = await admin
      .from("profiles")
      .select("id, nombre_completo, exclude_from_metrics");
    const nameMap = new Map<string, string>();
    const excludedIds = new Set<string>();
    profiles?.forEach((p: any) => {
      nameMap.set(p.id, p.nombre_completo || "—");
      if (p.exclude_from_metrics) excludedIds.add(p.id);
    });
    let excludedUserId: string | null = excludedIds.size > 0 ? Array.from(excludedIds)[0] : null;

    // ---- Última actividad por usuario (acción real, no login) ----
    // Combina MAX(created_at/timestamps) en audit_log + tablas operativas dentro del rango.
    const fromTs = from.getTime();
    const toTs = to.getTime();
    const lastActivityMap = new Map<string, number>();
    const pushTs = (uid: string | null | undefined, iso: string | null | undefined) => {
      if (!uid || !iso) return;
      if (excludedUserId && uid === excludedUserId) return;
      const ts = new Date(iso).getTime();
      if (isNaN(ts)) return;
      if (ts < fromTs || ts > toTs) return;
      const prev = lastActivityMap.get(uid) ?? 0;
      if (ts > prev) lastActivityMap.set(uid, ts);
    };

    const [auditAct, movAct, alqCreatedAct, alqDevAct, lavAct, talAct] = await Promise.all([
      admin.from("audit_log").select("user_id, created_at").gte("created_at", fromIso).lte("created_at", toIso).limit(50000),
      admin.from("movimientos").select("user_id, created_at").gte("created_at", fromIso).lte("created_at", toIso).limit(50000),
      admin.from("alquileres").select("user_id, created_at").gte("created_at", fromIso).lte("created_at", toIso).limit(50000),
      admin.from("alquileres").select("user_id, fecha_devolucion_real").gte("fecha_devolucion_real", fromIso).lte("fecha_devolucion_real", toIso).limit(50000),
      admin.from("ordenes_lavanderia").select("user_id, created_at").gte("created_at", fromIso).lte("created_at", toIso).limit(50000),
      admin.from("ordenes_taller").select("user_id, created_at").gte("created_at", fromIso).lte("created_at", toIso).limit(50000),
    ]);
    (auditAct.data ?? []).forEach((r: any) => pushTs(r.user_id, r.created_at));
    (movAct.data ?? []).forEach((r: any) => pushTs(r.user_id, r.created_at));
    (alqCreatedAct.data ?? []).forEach((r: any) => pushTs(r.user_id, r.created_at));
    (alqDevAct.data ?? []).forEach((r: any) => pushTs(r.user_id, r.fecha_devolucion_real));
    (lavAct.data ?? []).forEach((r: any) => pushTs(r.user_id, r.created_at));
    (talAct.data ?? []).forEach((r: any) => pushTs(r.user_id, r.created_at));

    const ultimo_ingreso = Array.from(lastActivityMap.entries())
      .map(([uid, ts]) => {
        const iso = new Date(ts).toISOString();
        const dias = Math.floor((Date.now() - ts) / 86400000);
        return {
          user_id: uid,
          nombre: nameMap.get(uid) || "—",
          last_sign_in_at: iso,
          dias_desde_ultimo: dias,
        };
      })
      .sort((a, b) => new Date(b.last_sign_in_at).getTime() - new Date(a.last_sign_in_at).getTime());

    // ---- audit_log dentro del rango ----
    const { data: auditRows } = await admin
      .from("audit_log")
      .select("user_id, entidad, accion, created_at")
      .gte("created_at", fromIso)
      .lte("created_at", toIso)
      .limit(50000);

    const audit = (auditRows ?? []).filter(
      (a: any) => !excludedUserId || a.user_id !== excludedUserId,
    );

    // DAU/WAU/MAU
    const usersHoy = new Set<string>();
    const usersWeek = new Set<string>();
    const usersMonth = new Set<string>();
    audit.forEach((a: any) => {
      if (!a.user_id) return;
      const ts = new Date(a.created_at).getTime();
      if (ts >= startToday.getTime()) usersHoy.add(a.user_id);
      if (ts >= startWeek.getTime()) usersWeek.add(a.user_id);
      if (ts >= startMonth.getTime()) usersMonth.add(a.user_id);
    });

    // Actividad por usuario (rango)
    const userCount = new Map<string, number>();
    audit.forEach((a: any) => {
      if (!a.user_id) return;
      userCount.set(a.user_id, (userCount.get(a.user_id) ?? 0) + 1);
    });
    const actividad_por_usuario = Array.from(userCount.entries())
      .map(([uid, total]) => ({ nombre: nameMap.get(uid) || "—", total }))
      .sort((a, b) => b.total - a.total);

    // Top 5 usuarios derivado del rango seleccionado
    const top_usuarios = actividad_por_usuario.slice(0, 5);

    // Actividad por módulo (entidad)
    const moduloCount = new Map<string, number>();
    audit.forEach((a: any) => {
      if (!a.entidad) return;
      moduloCount.set(a.entidad, (moduloCount.get(a.entidad) ?? 0) + 1);
    });
    const actividad_por_modulo = MODULOS.map((m) => ({
      modulo: m,
      total: moduloCount.get(m) ?? 0,
    }));

    // Serie actividad por día (rellena con 0 los días sin actividad — se rellena después con dayList)
    const serieMap = new Map<string, number>();
    audit.forEach((a: any) => {
      const d = new Date(a.created_at);
      const key = d.toISOString().slice(0, 10);
      serieMap.set(key, (serieMap.get(key) ?? 0) + 1);
    });

    // ---- Volumen operativo ----
    const altas = audit.filter(
      (a: any) => a.entidad === "disfraces" && a.accion === "CREATE",
    ).length;
    const bajas = audit.filter(
      (a: any) => a.entidad === "disfraces" && a.accion === "SOFT_DELETE",
    ).length;

    const excl = excludedUserId ?? "00000000-0000-0000-0000-000000000000";
    const [{ count: movimientos }, { count: alquileres }, { count: devoluciones }, { count: ordLav }, { count: ordTal }] =
      await Promise.all([
        admin.from("movimientos").select("*", { count: "exact", head: true }).gte("created_at", fromIso).lte("created_at", toIso).neq("user_id", excl),
        admin.from("alquileres").select("*", { count: "exact", head: true }).gte("created_at", fromIso).lte("created_at", toIso).neq("user_id", excl),
        admin.from("alquileres").select("*", { count: "exact", head: true }).gte("fecha_devolucion_real", fromIso).lte("fecha_devolucion_real", toIso).neq("user_id", excl),
        admin.from("ordenes_lavanderia").select("*", { count: "exact", head: true }).gte("created_at", fromIso).lte("created_at", toIso).neq("user_id", excl),
        admin.from("ordenes_taller").select("*", { count: "exact", head: true }).gte("created_at", fromIso).lte("created_at", toIso).neq("user_id", excl),
      ]);

    // ---- Series diarias: altas / bajas / movimientos ----
    const dayKey = (iso: string) => new Date(iso).toISOString().slice(0, 10);

    // Construir lista de días del rango (para que el gráfico tenga continuidad)
    const dayList: string[] = [];
    {
      const cursor = new Date(from);
      cursor.setHours(0, 0, 0, 0);
      const endDay = new Date(to);
      endDay.setHours(0, 0, 0, 0);
      while (cursor.getTime() <= endDay.getTime()) {
        dayList.push(cursor.toISOString().slice(0, 10));
        cursor.setDate(cursor.getDate() + 1);
      }
    }

    const altasMap = new Map<string, number>();
    const bajasMap = new Map<string, number>();
    audit.forEach((a: any) => {
      if (a.entidad !== "disfraces") return;
      const k = dayKey(a.created_at);
      if (a.accion === "CREATE") altasMap.set(k, (altasMap.get(k) ?? 0) + 1);
      else if (a.accion === "SOFT_DELETE") bajasMap.set(k, (bajasMap.get(k) ?? 0) + 1);
    });

    // Movimientos por día (consulta directa a la tabla)
    const { data: movRows } = await admin
      .from("movimientos")
      .select("created_at")
      .gte("created_at", fromIso)
      .lte("created_at", toIso)
      .neq("user_id", excl)
      .limit(50000);
    const movMap = new Map<string, number>();
    (movRows ?? []).forEach((m: any) => {
      const k = dayKey(m.created_at);
      movMap.set(k, (movMap.get(k) ?? 0) + 1);
    });

    const serie_altas = dayList.map((fecha) => ({ fecha, total: altasMap.get(fecha) ?? 0 }));
    const serie_bajas = dayList.map((fecha) => ({ fecha, total: bajasMap.get(fecha) ?? 0 }));
    const serie_movimientos = dayList.map((fecha) => ({ fecha, total: movMap.get(fecha) ?? 0 }));
    const serie_actividad = dayList.map((fecha) => ({ fecha, total: serieMap.get(fecha) ?? 0 }));

    const todayKey = new Date().toISOString().slice(0, 10);
    const hoy = {
      altas: altasMap.get(todayKey) ?? 0,
      bajas: bajasMap.get(todayKey) ?? 0,
      movimientos: movMap.get(todayKey) ?? 0,
    };

    const response: MetricsResponse = {
      range: { from: fromIso, to: toIso },
      usuarios_activos: {
        hoy: usersHoy.size,
        semana: usersWeek.size,
        mes: usersMonth.size,
      },
      ultimo_ingreso,
      actividad_por_usuario,
      top_usuarios,
      actividad_por_modulo,
      volumen: {
        altas,
        bajas,
        movimientos: movimientos ?? 0,
        alquileres: alquileres ?? 0,
        devoluciones: devoluciones ?? 0,
        ordenes_lavanderia: ordLav ?? 0,
        ordenes_taller: ordTal ?? 0,
      },
      hoy,
      serie_actividad,
      serie_altas,
      serie_bajas,
      serie_movimientos,
    };

    return new Response(JSON.stringify(response), {
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  } catch (e) {
    console.error("dashboard-metrics error", e);
    return new Response(JSON.stringify({ error: String(e?.message || e) }), {
      status: 500,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }
});
