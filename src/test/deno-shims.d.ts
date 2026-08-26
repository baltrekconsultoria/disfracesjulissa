// Shims SOLO para typecheck del proyecto web: los módulos compartidos de las Edge
// Functions (runtime Deno) se importan desde los tests unitarios.
declare const Deno: { env: { get(name: string): string | undefined } };
declare module 'npm:@supabase/supabase-js@2' {
  export type SupabaseClient = any;
}
