import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type",
};

const ESTADOS_EN_CURSO = ["reservado", "activo", "vencido", "observado"];

function json(body: unknown, status: number) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response(null, { headers: corsHeaders });
  }

  try {
    const authHeader = req.headers.get("Authorization");
    if (!authHeader?.startsWith("Bearer ")) {
      return json({ error: "No autorizado" }, 401);
    }

    const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
    const supabaseAnonKey = Deno.env.get("SUPABASE_ANON_KEY")!;
    const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;

    const callerClient = createClient(supabaseUrl, supabaseAnonKey, {
      global: { headers: { Authorization: authHeader } },
    });
    const { data: callerUser, error: userErr } = await callerClient.auth.getUser();
    if (userErr || !callerUser?.user?.id) {
      return json({ error: "Token inválido" }, 401);
    }

    const admin = createClient(supabaseUrl, serviceRoleKey);

    const { data: esAdmin } = await admin.rpc("has_role", {
      _user_id: callerUser.user.id,
      _role: "admin",
    });
    if (!esAdmin) {
      return json({ error: "Solo administradores pueden eliminar clientes." }, 403);
    }

    const { cliente_id, modo } = await req.json();
    if (!cliente_id || (modo !== "hard" && modo !== "archive")) {
      return json({ error: "Parámetros inválidos" }, 400);
    }

    const { data: cliente } = await admin
      .from("clientes")
      .select("id, nombre, dni")
      .eq("id", cliente_id)
      .maybeSingle();
    if (!cliente) return json({ error: "El cliente ya no existe." }, 404);

    if (modo === "archive") {
      const { error } = await admin
        .from("clientes")
        .update({ activo: false })
        .eq("id", cliente_id);
      if (error) return json({ error: error.message }, 500);
      return json({ success: true, modo: "archive" }, 200);
    }

    // Comercial V4: un cliente con beneficios comerciales registrados no se borra definitivamente.
    // Se comprueba ANTES de cualquier borrado para no dejar eliminaciones parciales.
    const { count: beneficios, error: benErr } = await admin
      .from("promocion_usos")
      .select("id", { count: "exact", head: true })
      .eq("cliente_id", cliente_id);
    if (benErr) return json({ error: benErr.message }, 500);
    if ((beneficios ?? 0) > 0) {
      return json({ error: "No se puede eliminar: el cliente tiene beneficios comerciales registrados. Archívelo en su lugar." }, 409);
    }

    // Modo hard: bloquear si hay alquileres en curso
    const { data: alquileres, error: alqErr } = await admin
      .from("alquileres")
      .select("id, estado, numero_contrato")
      .eq("cliente_id", cliente_id);
    if (alqErr) return json({ error: alqErr.message }, 500);

    const enCurso = (alquileres ?? []).filter((a: any) =>
      ESTADOS_EN_CURSO.includes(a.estado)
    );
    if (enCurso.length > 0) {
      return json(
        {
          error:
            `No se puede eliminar: el cliente tiene ${enCurso.length} alquiler(es) en curso.`,
          en_curso: enCurso.length,
          contratos: [...new Set(enCurso.map((a: any) => a.numero_contrato))],
        },
        409
      );
    }

    const contratosNums = [
      ...new Set((alquileres ?? []).map((a: any) => a.numero_contrato).filter(Boolean)),
    ] as string[];

    const resumen = {
      alquileres: alquileres?.length ?? 0,
      contratos: 0,
      pagos: 0,
      envios: 0,
    };

    if (contratosNums.length > 0) {
      const { count: pagosCount } = await admin
        .from("alquiler_pagos")
        .select("id", { count: "exact", head: true })
        .in("numero_contrato", contratosNums);
      resumen.pagos = pagosCount ?? 0;

      const { error: e1 } = await admin
        .from("alquiler_pagos")
        .delete()
        .in("numero_contrato", contratosNums);
      if (e1) return json({ error: `pagos: ${e1.message}` }, 500);

      const { count: enviosCount } = await admin
        .from("kommo_envios")
        .select("id", { count: "exact", head: true })
        .in("numero_contrato", contratosNums);
      resumen.envios = enviosCount ?? 0;

      const { error: e2 } = await admin
        .from("kommo_envios")
        .delete()
        .in("numero_contrato", contratosNums);
      if (e2) return json({ error: `envios: ${e2.message}` }, 500);

      const { error: e3 } = await admin
        .from("contrato_correcciones")
        .delete()
        .in("numero_contrato", contratosNums);
      if (e3) return json({ error: `correcciones: ${e3.message}` }, 500);
    }

    // Traslados vinculados a los alquileres del cliente
    const alquilerIds = (alquileres ?? []).map((a: any) => a.id);
    if (alquilerIds.length > 0) {
      await admin
        .from("traslados")
        .update({ alquiler_id: null })
        .in("alquiler_id", alquilerIds);
    }

    const { error: e4 } = await admin
      .from("alquileres")
      .delete()
      .eq("cliente_id", cliente_id);
    if (e4) return json({ error: `alquileres: ${e4.message}` }, 500);

    if (contratosNums.length > 0) {
      const { count: contratosCount } = await admin
        .from("contratos")
        .select("numero_contrato", { count: "exact", head: true })
        .eq("cliente_id", cliente_id);
      resumen.contratos = contratosCount ?? 0;

      const { error: e5 } = await admin
        .from("contratos")
        .delete()
        .eq("cliente_id", cliente_id);
      if (e5) return json({ error: `contratos: ${e5.message}` }, 500);
    }

    await admin
      .from("kommo_prereservas")
      .update({ cliente_id: null })
      .eq("cliente_id", cliente_id);

    const { error: e6 } = await admin.from("clientes").delete().eq("id", cliente_id);
    if (e6) return json({ error: `cliente: ${e6.message}` }, 500);

    return json({ success: true, modo: "hard", resumen }, 200);
  } catch (err) {
    return json({ error: "Error interno: " + String((err as Error)?.message ?? err) }, 500);
  }
});
