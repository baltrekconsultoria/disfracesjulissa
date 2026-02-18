import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";

export interface AuditEntry {
  accion: string;
  created_at: string;
  user_name: string | null;
}

export function useAuditInfo(disfrazId: string | null) {
  return useQuery({
    queryKey: ["audit-info", disfrazId],
    enabled: !!disfrazId,
    queryFn: async () => {
      // Get last UPDATE and last SOFT_DELETE from audit_log
      const { data, error } = await supabase
        .from("audit_log")
        .select("accion, created_at, user_id")
        .eq("entidad", "disfraces")
        .eq("entidad_id", disfrazId!)
        .in("accion", ["UPDATE", "SOFT_DELETE"])
        .order("created_at", { ascending: false })
        .limit(20);

      if (error) throw error;

      // Get unique user_ids to resolve names
      const userIds = [...new Set((data || []).map((d) => d.user_id).filter(Boolean))] as string[];
      let profileMap: Record<string, string> = {};

      if (userIds.length > 0) {
        const { data: profiles } = await supabase
          .from("profiles")
          .select("id, nombre_completo")
          .in("id", userIds);
        if (profiles) {
          profileMap = Object.fromEntries(profiles.map((p) => [p.id, p.nombre_completo]));
        }
      }

      const lastUpdate = data?.find((d) => d.accion === "UPDATE");
      const lastBaja = data?.find((d) => d.accion === "SOFT_DELETE");

      return {
        lastUpdate: lastUpdate
          ? { accion: lastUpdate.accion, created_at: lastUpdate.created_at, user_name: lastUpdate.user_id ? profileMap[lastUpdate.user_id] ?? null : null }
          : null,
        lastBaja: lastBaja
          ? { accion: lastBaja.accion, created_at: lastBaja.created_at, user_name: lastBaja.user_id ? profileMap[lastBaja.user_id] ?? null : null }
          : null,
      };
    },
  });
}
