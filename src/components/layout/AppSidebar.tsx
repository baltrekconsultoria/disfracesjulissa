import {
  Package, LayoutDashboard, Truck, ClipboardCheck, Sparkles,
  Wrench, QrCode, Building2, Users, LogOut, Activity, ListChecks,
  FileText, ArrowLeftRight, PackageCheck, Zap, Inbox,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { useLocation, useNavigate } from "react-router-dom";
import { useAuth } from "@/hooks/useAuth";
import { usePermissions } from "@/hooks/usePermissions";
import { Button } from "@/components/ui/button";
import type { ModuleKey } from "@/lib/constants";
import { mostrarComercialQa } from "@/lib/comercial/qaFlag";

interface NavItem {
  icon: typeof Package;
  label: string;
  href: string;
  disabled: boolean;
  module?: ModuleKey;
  adminOnly?: boolean;
}

const NAV_ITEMS: NavItem[] = [
  { icon: LayoutDashboard, label: "Dashboard", href: "#", disabled: true },
  { icon: Activity, label: "Usabilidad del App", href: "/usabilidad", disabled: false, module: "dashboard" },
  { icon: Package, label: "Inventario", href: "/", disabled: false, module: "inventario" },
  { icon: Building2, label: "Ubicaciones", href: "/ubicaciones", disabled: false, module: "ubicaciones" },
  { icon: Users, label: "Usuarios", href: "/usuarios", disabled: false, module: "usuarios" },
  { icon: ListChecks, label: "Catálogos", href: "/catalogos", disabled: false, adminOnly: true },
  { icon: FileText, label: "Alquileres", href: "/alquileres", disabled: false, module: "alquileres" },
  ...(mostrarComercialQa ? [{ icon: Users, label: "Clientes y promociones", href: "/comercial-qa", disabled: false, adminOnly: true }] : []),
  { icon: Inbox, label: "Prereservas Kommo", href: "/alquileres/prereservas", disabled: false, module: "alquileres" },
  { icon: ArrowLeftRight, label: "Traslados", href: "/traslados", disabled: false, module: "traslados" },
  { icon: PackageCheck, label: "Transferencias", href: "/transferencias", disabled: false, module: "transferencias" },
  { icon: Truck, label: "Movimientos", href: "/movimientos", disabled: false, module: "movimientos" },
  { icon: ClipboardCheck, label: "Recepción", href: "/recepcion", disabled: false, module: "recepcion" },
  { icon: Sparkles, label: "Lavandería", href: "/lavanderia", disabled: false, module: "lavanderia" },
  { icon: Wrench, label: "Taller", href: "/taller", disabled: false, module: "taller" },
  { icon: QrCode, label: "Trazabilidad QR", href: "/trazabilidad", disabled: false },
  { icon: Zap, label: "Prueba Kommo", href: "/kommo-test", disabled: false, adminOnly: true },
];

/** Reusable sidebar content – used both in desktop aside and mobile sheet */
export function SidebarContent({ onNavigate }: { onNavigate?: () => void }) {
  const location = useLocation();
  const navigate = useNavigate();
  const { profile, isAdmin, signOut } = useAuth();
  const { canAccess, loading } = usePermissions();

  const handleSignOut = async () => {
    await signOut();
    navigate("/login");
  };

  const visibleItems = NAV_ITEMS.filter((item) => {
    if (item.disabled) return true;
    if (item.adminOnly) return isAdmin;
    if (!item.module) return true;
    if (loading) return false;
    return canAccess(item.module);
  });

  return (
    <div className="flex h-full flex-col">
      <div className="flex h-16 items-center gap-3 px-6 border-b border-sidebar-border">
        <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-sidebar-primary text-sidebar-primary-foreground font-display font-bold text-lg">
          J
        </div>
        <div>
          <p className="font-display text-sm font-bold text-sidebar-primary-foreground">Disfraces Julissa</p>
          <p className="text-[11px] text-sidebar-foreground/60">Sistema Logístico</p>
        </div>
      </div>

      <nav className="flex-1 space-y-1 px-3 py-4">
        {visibleItems.map((item) => (
          <button
            key={item.label}
            type="button"
            disabled={item.disabled}
            onClick={() => {
              if (!item.disabled) {
                navigate(item.href);
                onNavigate?.();
              }
            }}
            className={cn(
              "flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium transition-colors text-left",
              item.disabled
                ? "text-sidebar-foreground/30 cursor-not-allowed"
                : "text-sidebar-foreground hover:bg-sidebar-accent hover:text-sidebar-accent-foreground",
              !item.disabled && location.pathname === item.href && "bg-sidebar-accent text-sidebar-accent-foreground"
            )}
          >
            <item.icon className="h-4 w-4" />
            {item.label}
            {item.disabled && (
              <span className="ml-auto text-[10px] uppercase tracking-wider text-sidebar-foreground/25">Próx.</span>
            )}
          </button>
        ))}
      </nav>

      <div className="border-t border-sidebar-border px-4 py-3 space-y-2">
        {profile && (
          <p className="text-xs text-sidebar-foreground/60 truncate">{profile.nombre_completo}</p>
        )}
        <Button
          variant="ghost"
          size="sm"
          className="w-full justify-start text-sidebar-foreground/60 hover:text-sidebar-foreground hover:bg-sidebar-accent"
          onClick={handleSignOut}
        >
          <LogOut className="h-3.5 w-3.5 mr-2" />
          Cerrar Sesión
        </Button>
        <p className="text-[10px] text-sidebar-foreground/30">v1.0 · Inventario</p>
      </div>
    </div>
  );
}

/** Desktop-only fixed sidebar */
export default function AppSidebar() {
  return (
    <aside className="fixed inset-y-0 left-0 z-30 hidden md:flex w-64 flex-col bg-sidebar text-sidebar-foreground border-r border-sidebar-border">
      <SidebarContent />
    </aside>
  );
}
