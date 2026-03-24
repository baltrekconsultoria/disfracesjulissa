import { Navigate } from "react-router-dom";
import { useAuth } from "@/hooks/useAuth";
import { usePermissions } from "@/hooks/usePermissions";
import type { ModuleKey } from "@/lib/constants";

interface Props {
  children: React.ReactNode;
  requireAdmin?: boolean;
  requiredModule?: ModuleKey;
  requiredAction?: "read" | "write";
}

export default function ProtectedRoute({
  children,
  requireAdmin = false,
  requiredModule,
  requiredAction = "read",
}: Props) {
  const { session, isAdmin, role, loading } = useAuth();
  const { hasPermission, loading: permLoading } = usePermissions();

  if (loading || permLoading || (session && requireAdmin && role === null)) {
    return (
      <div className="flex h-screen items-center justify-center bg-background">
        <div className="h-8 w-8 animate-spin rounded-full border-4 border-primary border-t-transparent" />
      </div>
    );
  }

  if (!session) {
    return <Navigate to="/login" replace />;
  }

  if (requireAdmin && !isAdmin) {
    return <Navigate to="/" replace />;
  }

  if (requiredModule && !hasPermission(requiredModule, requiredAction)) {
    return <Navigate to="/" replace />;
  }

  return <>{children}</>;
}
