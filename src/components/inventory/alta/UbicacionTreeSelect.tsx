import { useState } from "react";
import { ChevronRight, ChevronDown, Building2, Layers, LayoutGrid, Grid3X3, MapPin, Check } from "lucide-react";
import { cn } from "@/lib/utils";
import { useUbicaciones, buildTree, type Ubicacion } from "@/hooks/useUbicaciones";
import { Skeleton } from "@/components/ui/skeleton";

type TreeNode = Ubicacion & { children: TreeNode[] };

const ICONS: Record<string, React.ElementType> = {
  almacen: Building2,
  piso: Layers,
  bloque: LayoutGrid,
  seccion: Grid3X3,
  sector: MapPin,
};

interface NodeProps {
  node: TreeNode;
  selected: string | null;
  onSelect: (id: string, path: string) => void;
  expanded: Set<string>;
  toggle: (id: string) => void;
}

function TreeNodeItem({ node, selected, onSelect, expanded, toggle }: NodeProps) {
  const Icon = ICONS[node.tipo] ?? Building2;
  const isCuarto = node.tipo === "sector";
  const isExpanded = expanded.has(node.id);
  const isSelected = selected === node.id;
  const hasChildren = node.children.length > 0;

  return (
    <div>
      <div
        className={cn(
          "flex items-center gap-1.5 rounded-md px-2 py-1.5 text-sm transition-colors",
          isCuarto
            ? "cursor-pointer hover:bg-accent/10"
            : "cursor-default text-muted-foreground",
          isSelected && "bg-primary/10 text-primary font-medium"
        )}
        style={{ paddingLeft: `${node.level * 20 + 8}px` }}
        onClick={() => {
          if (isCuarto) onSelect(node.id, node.path);
          else if (hasChildren) toggle(node.id);
        }}
      >
        {hasChildren ? (
          <button
            type="button"
            className="shrink-0 p-0.5 hover:bg-muted rounded"
            onClick={(e) => {
              e.stopPropagation();
              toggle(node.id);
            }}
          >
            {isExpanded ? <ChevronDown className="h-3.5 w-3.5" /> : <ChevronRight className="h-3.5 w-3.5" />}
          </button>
        ) : (
          <span className="w-5" />
        )}
        <Icon className="h-4 w-4 shrink-0" />
        <span className="truncate">{node.nombre}</span>
        {isSelected && <Check className="h-4 w-4 ml-auto text-primary shrink-0" />}
      </div>
      {isExpanded &&
        node.children.map((child) => (
          <TreeNodeItem
            key={child.id}
            node={child as TreeNode}
            selected={selected}
            onSelect={onSelect}
            expanded={expanded}
            toggle={toggle}
          />
        ))}
    </div>
  );
}

interface Props {
  value: string | null;
  onChange: (id: string | null, path: string | null) => void;
}

export default function UbicacionTreeSelect({ value, onChange }: Props) {
  const { data: ubicaciones, isLoading } = useUbicaciones();
  const [expanded, setExpanded] = useState<Set<string>>(new Set());

  const tree = ubicaciones ? buildTree(ubicaciones) : [];

  // Auto-expand parents of selected value
  if (value && ubicaciones && expanded.size === 0) {
    const sel = ubicaciones.find((u) => u.id === value);
    if (sel) {
      const ids = new Set<string>();
      let current = sel;
      while (current.parent_id) {
        ids.add(current.parent_id);
        current = ubicaciones.find((u) => u.id === current.parent_id)!;
        if (!current) break;
      }
      if (ids.size > 0) setExpanded(ids);
    }
  }

  const toggle = (id: string) => {
    setExpanded((prev) => {
      const next = new Set(prev);
      next.has(id) ? next.delete(id) : next.add(id);
      return next;
    });
  };

  if (isLoading) {
    return (
      <div className="space-y-2 p-2">
        {Array.from({ length: 3 }).map((_, i) => (
          <Skeleton key={i} className="h-7 w-full" />
        ))}
      </div>
    );
  }

  if (tree.length === 0) {
    return (
      <p className="text-sm text-muted-foreground p-3">
        No hay ubicaciones configuradas. Crea almacenes, pisos y cuartos primero.
      </p>
    );
  }

  const selectedPath = value ? ubicaciones?.find((u) => u.id === value)?.path : null;

  return (
    <div>
      <div className="border rounded-lg max-h-52 overflow-y-auto py-1">
        {tree.map((node) => (
          <TreeNodeItem
            key={node.id}
            node={node as TreeNode}
            selected={value}
            onSelect={(id, path) => onChange(id, path)}
            expanded={expanded}
            toggle={toggle}
          />
        ))}
      </div>
      {value && (
        <div className="flex items-center justify-between mt-2">
          <p className="text-xs text-muted-foreground truncate">
            Seleccionado: <span className="font-medium text-foreground">{selectedPath}</span>
          </p>
          <button
            type="button"
            className="text-xs text-destructive hover:underline"
            onClick={() => onChange(null, null)}
          >
            Quitar
          </button>
        </div>
      )}
    </div>
  );
}
