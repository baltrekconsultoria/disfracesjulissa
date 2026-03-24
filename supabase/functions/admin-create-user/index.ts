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

    // Verify caller is admin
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
        JSON.stringify({ error: "Solo administradores pueden crear usuarios" }),
        { status: 403, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    const { dni, nombres, apellidos, celular, password, role_id, permission_ids } = await req.json();

    // Support legacy field
    const nombre_completo_legacy = nombres && apellidos
      ? `${nombres} ${apellidos}`.trim()
      : nombres || "";

    // Validate inputs
    if (!dni || !nombres || !password) {
      return new Response(
        JSON.stringify({ error: "DNI, nombres y contraseña son requeridos" }),
        { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    if (!/^\d{7,8}$/.test(dni)) {
      return new Response(
        JSON.stringify({ error: "DNI debe tener 7-8 dígitos numéricos" }),
        { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    if (password.length < 6) {
      return new Response(
        JSON.stringify({ error: "La contraseña debe tener al menos 6 caracteres" }),
        { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    const email = `${dni}@disfracesjulissa.app`;

    // Create user with admin client (auto-confirms)
    const { data: newUser, error: createErr } = await adminClient.auth.admin.createUser({
      email,
      password,
      email_confirm: true,
      user_metadata: { nombre_completo: nombre_completo_legacy },
    });

    if (createErr) {
      const msg = createErr.message.includes("already been registered")
        ? "Ya existe un usuario con ese DNI"
        : createErr.message;
      return new Response(JSON.stringify({ error: msg }), {
        status: 400,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const userId = newUser.user.id;

    // Update profile with extra fields (profile is auto-created by trigger)
    const profileUpdates: Record<string, unknown> = {};
    if (apellidos) profileUpdates.apellidos = apellidos;
    if (celular) profileUpdates.celular = celular;
    if (role_id) profileUpdates.role_id = role_id;
    if (nombre_completo_legacy) profileUpdates.nombre_completo = nombre_completo_legacy;

    if (Object.keys(profileUpdates).length > 0) {
      await adminClient.from("profiles").update(profileUpdates).eq("id", userId);
    }

    // Assign app_role (keep backward compat with user_roles table)
    // If user has Administración role, assign admin; otherwise usuario
    let appRole = "usuario";
    if (role_id) {
      const { data: roleData } = await adminClient
        .from("roles")
        .select("nombre")
        .eq("id", role_id)
        .maybeSingle();
      if (roleData?.nombre === "Administración") {
        appRole = "admin";
      }
    }
    await adminClient.from("user_roles").insert({ user_id: userId, role: appRole });

    // Insert user_permissions if provided (overrides)
    if (permission_ids && Array.isArray(permission_ids) && permission_ids.length > 0) {
      const permRows = permission_ids.map((pid: string) => ({
        user_id: userId,
        permission_id: pid,
      }));
      await adminClient.from("user_permissions").insert(permRows);
    }

    return new Response(
      JSON.stringify({
        success: true,
        user: { id: userId, dni, nombres, apellidos },
      }),
      { status: 200, headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  } catch (err) {
    return new Response(JSON.stringify({ error: "Error interno del servidor" }), {
      status: 500,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }
});
