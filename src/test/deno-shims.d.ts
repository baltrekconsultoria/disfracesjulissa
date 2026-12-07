// Shims SOLO para typecheck del proyecto web: los módulos compartidos de las Edge
// Functions (runtime Deno) se importan desde los tests unitarios.
declare const Deno: {
  env: { get(name: string): string | undefined };
  serve(handler: (request: Request) => Response | Promise<Response>): void;
};
declare module 'npm:@supabase/supabase-js@2' {
  export { createClient } from '@supabase/supabase-js';
  export type SupabaseClient = any;
}
declare module 'npm:zod@3.23.8' {
  export { z } from 'zod';
}
