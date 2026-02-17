import { Package, LayoutDashboard, Truck, RotateCcw, Sparkles, Wrench, QrCode, Building2 } from "lucide-react";
import { cn } from "@/lib/utils";
import { useLocation } from "react-router-dom";

const NAV_ITEMS = [
  { icon: LayoutDashboard, label: "Dashboard", href: "#", disabled: true },
  { icon: Package, label: "Inventario", href: "/", disabled: false },
  { icon: Building2, label: "Ubicaciones", href: "/ubicaciones", disabled: false },
  { icon: Truck, label: "Movimientos", href: "#", disabled: true },
  { icon: RotateCcw, label: "Alquileres", href: "#", disabled: true },
  { icon: Sparkles, label: "Lavandería", href: "#", disabled: true },
  { icon: Wrench, label: "Taller", href: "#", disabled: true },
  { icon: QrCode, label: "Trazabilidad QR", href: "#", disabled: true },
];

export default function AppSidebar() {
  const location = useLocation();
  return (
    <aside className="fixed inset-y-0 left-0 z-30 flex w-64 flex-col bg-sidebar text-sidebar-foreground border-r border-sidebar-border">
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
        {NAV_ITEMS.map((item) => (
          <a
            key={item.label}
            href={item.disabled ? undefined : item.href}
            className={cn(
              "flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium transition-colors",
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
          </a>
        ))}
      </nav>

      <div className="border-t border-sidebar-border px-4 py-3">
        <p className="text-[10px] text-sidebar-foreground/30">v1.0 · Inventario</p>
      </div>
    </aside>
  );
}
