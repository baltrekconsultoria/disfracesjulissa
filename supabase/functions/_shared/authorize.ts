// Autenticación + autorización compartida para las edge functions de Kommo.
import { createClient, type SupabaseClient } from 'npm:@supabase/supabase-js@2';

export interface AuthResult {
  ok: boolean;
  status: number;
  message?: string;
  userId?: string;
  admin?: SupabaseClient;
}

/**
 * Exige un usuario autenticado que además sea admin o tenga el permiso indicado.
 * El cliente service role solo se devuelve cuando la autorización es correcta.
 */
export async function authorize(
  req: Request,
  modulo: string,
  accion: string,
): Promise<AuthResult> {
  const SUPABASE_URL = Deno.env.get('SUPABASE_URL')!;
  const ANON = Deno.env.get('SUPABASE_ANON_KEY')!;
  const SERVICE = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;

  const authHeader = req.headers.get('Authorization') ?? '';
  if (!authHeader) return { ok: false, status: 401, message: 'No autenticado.' };

  const userClient = createClient(SUPABASE_URL, ANON, {
    global: { headers: { Authorization: authHeader } },
  });
  const { data: userData } = await userClient.auth.getUser();
  const user = userData?.user;
  if (!user) return { ok: false, status: 401, message: 'No autenticado.' };

  const admin = createClient(SUPABASE_URL, SERVICE);

  const [{ data: esAdmin }, { data: tienePermiso }] = await Promise.all([
    admin.rpc('has_role', { _user_id: user.id, _role: 'admin' }),
    admin.rpc('has_permission', { _user_id: user.id, _module: modulo, _action: accion }),
  ]);

  if (!esAdmin && !tienePermiso) {
    return { ok: false, status: 403, message: 'No autorizado para gestionar envíos a Kommo.' };
  }

  return { ok: true, status: 200, userId: user.id, admin };
}

/** Solo administradores (rol admin). Usado por el modo diagnóstico de build. */
export async function isAdminRequest(req: Request): Promise<boolean> {
  const authHeader = req.headers.get('Authorization') ?? '';
  if (!authHeader) return false;
  const userClient = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_ANON_KEY')!, {
    global: { headers: { Authorization: authHeader } },
  });
  const { data } = await userClient.auth.getUser();
  if (!data?.user) return false;
  const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);
  const { data: esAdmin } = await admin.rpc('has_role', { _user_id: data.user.id, _role: 'admin' });
  return esAdmin === true;
}
