import { usePermissions } from "@/hooks/usePermissions";
import type { ModuleKey } from "@/lib/constants";

interface Props {
  module: ModuleKey;
  children: React.ReactNode;
  fallback?: React.ReactNode;
}

/**
 * Hides children if the current user only has read access to the module.
 * Renders children only if user has write permission.
 */
export default function WriteGuard({ module, children, fallback = null }: Props) {
  const { hasPermission, loading } = usePermissions();

  if (loading) return null;
  if (!hasPermission(module, "write")) return <>{fallback}</>;
  return <>{children}</>;
}
