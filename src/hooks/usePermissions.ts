import { useCallback } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import type { ModuleKey } from "@/lib/constants";

interface Permission {
  module: string;
  action: string;
}

async function fetchPermissions(userId: string, isAdmin: boolean): Promise<Permission[]> {
  if (isAdmin) return [];

  // First check user_permissions (overrides)
  const { data: userPerms } = await supabase
    .from("user_permissions")
    .select("permission_id, permissions:permission_id(module, action)")
    .eq("user_id", userId);

  if (userPerms && userPerms.length > 0) {
    return userPerms.map((up: any) => up.permissions).filter(Boolean);
  }

  // Fall back to role_permissions via profile.role_id
  const { data: profile } = await supabase
    .from("profiles")
    .select("role_id")
    .eq("id", userId)
    .maybeSingle();

  if (profile?.role_id) {
    const { data: rolePerms } = await supabase
      .from("role_permissions")
      .select("permission_id, permissions:permission_id(module, action)")
      .eq("role_id", profile.role_id);

    if (rolePerms) {
      return rolePerms.map((rp: any) => rp.permissions).filter(Boolean);
    }
  }

  return [];
}

export function usePermissions() {
  const { user, isAdmin, loading: authLoading } = useAuth();

  const { data: permissions = [], isLoading } = useQuery({
    queryKey: ["user-permissions", user?.id],
    enabled: !!user && !authLoading,
    queryFn: () => fetchPermissions(user!.id, isAdmin),
    staleTime: 5 * 60 * 1000,
    gcTime: 30 * 60 * 1000,
  });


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

  return { permissions, hasPermission, canAccess, loading: isLoading || authLoading };
}
