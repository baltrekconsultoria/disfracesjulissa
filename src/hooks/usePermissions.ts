import { useState, useEffect, useCallback } from "react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import type { ModuleKey } from "@/lib/constants";

interface Permission {
  module: string;
  action: string;
}

export function usePermissions() {
  const { user, isAdmin, loading: authLoading } = useAuth();
  const [permissions, setPermissions] = useState<Permission[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (authLoading) return;

    if (!user) {
      setPermissions([]);
      setLoading(false);
      return;
    }

    // Admins get all permissions implicitly
    if (isAdmin) {
      setPermissions([]);
      setLoading(false);
      return;
    }

    const fetchPermissions = async () => {
      // First check user_permissions (overrides)
      const { data: userPerms } = await supabase
        .from("user_permissions")
        .select("permission_id, permissions:permission_id(module, action)")
        .eq("user_id", user.id);

      if (userPerms && userPerms.length > 0) {
        const perms = userPerms
          .map((up: any) => up.permissions)
          .filter(Boolean);
        setPermissions(perms);
        setLoading(false);
        return;
      }

      // Fall back to role_permissions via profile.role_id
      const { data: profile } = await supabase
        .from("profiles")
        .select("role_id")
        .eq("id", user.id)
        .maybeSingle();

      if (profile?.role_id) {
        const { data: rolePerms } = await supabase
          .from("role_permissions")
          .select("permission_id, permissions:permission_id(module, action)")
          .eq("role_id", profile.role_id);

        if (rolePerms) {
          const perms = rolePerms
            .map((rp: any) => rp.permissions)
            .filter(Boolean);
          setPermissions(perms);
        }
      }

      setLoading(false);
    };

    fetchPermissions();
  }, [user, isAdmin, authLoading]);

  const hasPermission = useCallback(
    (module: ModuleKey, action: "read" | "write"): boolean => {
      if (isAdmin) return true;
      return permissions.some((p) => p.module === module && p.action === action);
    },
    [permissions, isAdmin]
  );

  const canAccess = useCallback(
    (module: ModuleKey): boolean => {
      if (isAdmin) return true;
      return permissions.some((p) => p.module === module);
    },
    [permissions, isAdmin]
  );

  return { permissions, hasPermission, canAccess, loading: loading || authLoading };
}
