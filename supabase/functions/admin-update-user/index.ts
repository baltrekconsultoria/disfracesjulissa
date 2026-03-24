import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type",
};

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response(null, { headers: corsHeaders });
  }

  try {
    const authHeader = req.headers.get("Authorization");
    if (!authHeader?.startsWith("Bearer ")) {
      return new Response(JSON.stringify({ error: "No autorizado" }), {
        status: 401,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
    const supabaseAnonKey = Deno.env.get("SUPABASE_ANON_KEY")!;
    const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;

    const callerClient = createClient(supabaseUrl, supabaseAnonKey, {
      global: { headers: { Authorization: authHeader } },
    });

    const { data: callerUser, error: userErr } = await callerClient.auth.getUser();
    if (userErr || !callerUser?.user?.id) {
      return new Response(JSON.stringify({ error: "Token inválido" }), {
        status: 401,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const callerId = callerUser.user.id;
    const adminClient = createClient(supabaseUrl, serviceRoleKey);

    const { data: roleCheck } = await adminClient
      .from("user_roles")
      .select("role")
      .eq("user_id", callerId)
      .eq("role", "admin")
      .maybeSingle();

    if (!roleCheck) {
      return new Response(
        JSON.stringify({ error: "Solo administradores" }),
        { status: 403, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    const { user_id, nombres, apellidos, celular, nombre_completo, role, role_id, activo, password, permission_ids, dni } = await req.json();

    if (!user_id) {
      return new Response(JSON.stringify({ error: "user_id requerido" }), {
        status: 400,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    // Update profile
    const updates: Record<string, unknown> = {};
    if (nombres !== undefined) {
      updates.nombre_completo = apellidos ? `${nombres} ${apellidos}`.trim() : nombres;
    }
    if (nombre_completo !== undefined && nombres === undefined) {
      updates.nombre_completo = nombre_completo;
    }
    if (apellidos !== undefined) updates.apellidos = apellidos;
    if (celular !== undefined) updates.celular = celular;
    if (activo !== undefined) updates.activo = activo;
    if (role_id !== undefined) updates.role_id = role_id;
    if (dni !== undefined) updates.dni = dni;

    if (Object.keys(updates).length > 0) {
      await adminClient.from("profiles").update(updates).eq("id", user_id);
    }

    // Update auth email if DNI changed
    if (dni) {
      const newEmail = `${dni}@disfracesjulissa.app`;
      await adminClient.auth.admin.updateUserById(user_id, { email: newEmail });
    }

    // Update legacy role in user_roles
    if (role) {
      await adminClient.from("user_roles").delete().eq("user_id", user_id);
      await adminClient.from("user_roles").insert({ user_id, role });
    } else if (role_id) {
      // Sync app_role based on role name
      const { data: roleData } = await adminClient
        .from("roles")
        .select("nombre")
        .eq("id", role_id)
        .maybeSingle();
      const appRole = roleData?.nombre === "Administración" ? "admin" : "usuario";
      await adminClient.from("user_roles").delete().eq("user_id", user_id);
      await adminClient.from("user_roles").insert({ user_id, role: appRole });
    }

    // Sync user_permissions if provided
    if (permission_ids !== undefined && Array.isArray(permission_ids)) {
      await adminClient.from("user_permissions").delete().eq("user_id", user_id);
      if (permission_ids.length > 0) {
        const permRows = permission_ids.map((pid: string) => ({
          user_id,
          permission_id: pid,
        }));
        await adminClient.from("user_permissions").insert(permRows);
      }
    }

    // Update password
    if (password && password.length >= 6) {
      await adminClient.auth.admin.updateUserById(user_id, { password });
    }

    // Ban/unban
    if (activo === false) {
      await adminClient.auth.admin.updateUserById(user_id, { ban_duration: "876600h" });
    } else if (activo === true) {
      await adminClient.auth.admin.updateUserById(user_id, { ban_duration: "none" });
    }

    return new Response(JSON.stringify({ success: true }), {
      status: 200,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  } catch (err) {
    return new Response(JSON.stringify({ error: "Error interno" }), {
      status: 500,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }
});
