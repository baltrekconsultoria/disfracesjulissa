import { createClient } from "https://esm.sh/@supabase/supabase-js@2.57.4";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type",
};

interface Row {
  user_id: string;
  nombre: string;
  altas: number;
  bajas: number;
  movimientos: number;
  alquileres: number;
  devoluciones: number;
  lavanderia: number;
  taller: number;
  total: number;
}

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

    // Resolver UUIDs a excluir (usuarios marcados como exclude_from_metrics)
    const { data: excludedProfiles } = await admin
      .from("profiles")
      .select("id")
      .eq("exclude_from_metrics", true);
    const excludedIds = new Set<string>((excludedProfiles ?? []).map((p: any) => p.id));

    // Perfiles para nombres
    const { data: profiles } = await admin
      .from("profiles")
      .select("id, nombre_completo");
    const nameMap = new Map<string, string>();
    profiles?.forEach((p: any) => nameMap.set(p.id, p.nombre_completo || "—"));

    const rowsMap = new Map<string, Row>();
    const ensure = (uid: string): Row => {
      let r = rowsMap.get(uid);
      if (!r) {
        r = {
          user_id: uid,
          nombre: nameMap.get(uid) || "—",
          altas: 0, bajas: 0, movimientos: 0,
          alquileres: 0, devoluciones: 0,
          lavanderia: 0, taller: 0, total: 0,
        };
        rowsMap.set(uid, r);
      }
      return r;
    };

    const accept = (uid: string | null | undefined): uid is string =>
      !!uid && !excludedIds.has(uid);

    // Altas / Bajas — audit_log entidad=disfraces
    const { data: auditRows } = await admin
      .from("audit_log")
      .select("user_id, accion")
      .eq("entidad", "disfraces")
      .in("accion", ["CREATE", "SOFT_DELETE"])
      .gte("created_at", fromIso)
      .lte("created_at", toIso);
    auditRows?.forEach((r: any) => {
      if (!accept(r.user_id)) return;
      const row = ensure(r.user_id);
      if (r.accion === "CREATE") row.altas++;
      else if (r.accion === "SOFT_DELETE") row.bajas++;
    });

    // Movimientos
    const { data: movs } = await admin
      .from("movimientos")
      .select("user_id")
      .gte("created_at", fromIso)
      .lte("created_at", toIso);
    movs?.forEach((r: any) => {
      if (!accept(r.user_id)) return;
      ensure(r.user_id).movimientos++;
    });

    // Alquileres creados
    const { data: alq } = await admin
      .from("alquileres")
      .select("user_id")
      .gte("created_at", fromIso)
      .lte("created_at", toIso);
    alq?.forEach((r: any) => {
      if (!accept(r.user_id)) return;
      ensure(r.user_id).alquileres++;
    });

    // Devoluciones
    const { data: devs } = await admin
      .from("alquileres")
      .select("user_id")
      .eq("estado", "devuelto")
      .gte("fecha_devolucion_real", fromIso)
      .lte("fecha_devolucion_real", toIso);
    devs?.forEach((r: any) => {
      if (!accept(r.user_id)) return;
      ensure(r.user_id).devoluciones++;
    });

    // Lavandería
    const { data: lav } = await admin
      .from("ordenes_lavanderia")
      .select("user_id")
      .gte("created_at", fromIso)
      .lte("created_at", toIso);
    lav?.forEach((r: any) => {
      if (!accept(r.user_id)) return;
      ensure(r.user_id).lavanderia++;
    });

    // Taller
    const { data: tal } = await admin
      .from("ordenes_taller")
      .select("user_id")
      .gte("created_at", fromIso)
      .lte("created_at", toIso);
    tal?.forEach((r: any) => {
      if (!accept(r.user_id)) return;
      ensure(r.user_id).taller++;
    });

    const rows = Array.from(rowsMap.values()).map((r) => {
      r.total =
        r.altas + r.bajas + r.movimientos + r.alquileres +
        r.devoluciones + r.lavanderia + r.taller;
      return r;
    });
    rows.sort((a, b) => b.total - a.total);

    return new Response(
      JSON.stringify({ range: { from: fromIso, to: toIso }, rows }),
      { headers: { ...corsHeaders, "Content-Type": "application/json" } },
    );
  } catch (e) {
    return new Response(
      JSON.stringify({ error: (e as Error).message }),
      { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } },
    );
  }
});
