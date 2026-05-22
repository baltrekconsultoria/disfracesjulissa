import { useState } from "react";
import { Navigate } from "react-router-dom";
import { useAuth } from "@/hooks/useAuth";
import AppLayout from "@/components/layout/AppLayout";
import { Card } from "@/components/ui/card";
import { cn } from "@/lib/utils";
import TaxonomiaTable from "@/components/catalogos/TaxonomiaTable";
import type { TaxonomiaTipo } from "@/hooks/useTaxonomias";

type TabKey = string;

interface TabDef {
  key: TabKey;
  label: string;
  tipo: TaxonomiaTipo;
  parent?: string | null;
}

const TABS: TabDef[] = [
  { key: "tipo_disfraz", label: "Tipo de Disfraz", tipo: "tipo_disfraz" },
  { key: "categoria_vestuario", label: "Cat. Vestuario", tipo: "categoria_vestuario" },
  { key: "subcategoria_vestuario", label: "Subcat. Vestuario", tipo: "subcategoria_vestuario" },
  { key: "categoria_muneco", label: "Cat. Muñeco", tipo: "categoria_muneco" },
  { key: "subcategoria_muneco", label: "Subcat. Muñeco", tipo: "subcategoria_muneco" },
  { key: "temporada", label: "Temporadas", tipo: "temporada" },
  { key: "talla_adulto", label: "Tallas Adulto", tipo: "talla", parent: "adulto" },
  { key: "talla_nino", label: "Tallas Niño", tipo: "talla", parent: "niño" },
  { key: "pieza", label: "Piezas", tipo: "pieza" },
  { key: "tipo_lavado", label: "Tipos de Lavado", tipo: "tipo_lavado" },
];

export default function Catalogos() {
  const { isAdmin, loading } = useAuth();
  const [activeKey, setActiveKey] = useState<TabKey>(TABS[0].key);

  if (loading) return null;
  if (!isAdmin) return <Navigate to="/" replace />;

  const active = TABS.find((t) => t.key === activeKey) ?? TABS[0];

  return (
    <AppLayout>
      <div className="space-y-6">
        <div>
          <h1 className="text-2xl font-display font-bold">Catálogos</h1>
          <p className="text-sm text-muted-foreground">
            Administra las listas desplegables que aparecen en los formularios del sistema.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-[220px_1fr] gap-6">
          <Card className="p-2 h-fit">
            <nav className="flex flex-col gap-1">
              {TABS.map((t) => (
                <button
                  key={t.key}
                  onClick={() => setActiveKey(t.key)}
                  className={cn(
                    "text-left px-3 py-2 rounded-md text-sm transition-colors",
                    activeKey === t.key
                      ? "bg-primary text-primary-foreground"
                      : "hover:bg-muted text-foreground"
                  )}
                >
                  {t.label}
                </button>
              ))}
            </nav>
          </Card>

          <Card className="p-6">
            <TaxonomiaTable tipo={active.tipo} parent={active.parent} titulo={active.label} />
          </Card>
        </div>
      </div>
    </AppLayout>
  );
}
