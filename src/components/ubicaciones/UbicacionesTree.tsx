import { useState } from "react";
import { usePermissions } from "@/hooks/usePermissions";
import { Plus, Pencil, Trash2, ChevronRight, ChevronDown, Building2, Layers, LayoutGrid, Grid3X3, MapPin } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { ScrollArea } from "@/components/ui/scroll-area";
import {
  Dialog, DialogContent, DialogHeader, DialogTitle,
} from "@/components/ui/dialog";
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from "@/components/ui/select";
import {
  AlertDialog, AlertDialogContent, AlertDialogHeader, AlertDialogTitle,
  AlertDialogDescription, AlertDialogFooter, AlertDialogCancel, AlertDialogAction,
} from "@/components/ui/alert-dialog";
import {
  useUbicaciones, useCreateUbicacion, useUpdateUbicacion, useSoftDeleteUbicacion,
  buildTree, UBICACION_TIPOS, CHILD_TIPO,
} from "@/hooks/useUbicaciones";
import type { Ubicacion, UbicacionTipo } from "@/hooks/useUbicaciones";
import { cn } from "@/lib/utils";
import { BotonDescargar } from "@/components/common/BotonDescargar";
import { traerTodo } from "@/lib/exportar";
import { supabase } from "@/integrations/supabase/client";

/** Lista ubicaciones activas con la cantidad de disfraces activos asignados directamente. */
async function filasUbicaciones(lista: Ubicacion[]) {
  const { filas: disf } = await traerTodo(async (p, ps) => {
    const { data, error } = await supabase.from("disfraces").select("ubicacion_id")
      .eq("activo", true).not("ubicacion_id", "is", null).order("id").range(p * ps, p * ps + ps - 1);
    if (error) throw error;
    return { data: data ?? [] };
  }, 200000);
  const cnt: Record<string, number> = {};
  disf.forEach((d: any) => { cnt[d.ubicacion_id] = (cnt[d.ubicacion_id] ?? 0) + 1; });
  const filas = lista.filter((u) => u.activo)
    .map((u) => ({ ...u, cantidad: cnt[u.id] ?? 0 }))
    .sort((a, b) => a.path.localeCompare(b.path, "es", { numeric: true }));
  return { filas, truncado: false };
}

const TIPO_ICON: Record<UbicacionTipo, typeof Building2> = {
  almacen: Building2,
  piso: Layers,
  bloque: LayoutGrid,
  seccion: Grid3X3,
  sector: MapPin,
};

const CHILD_LABEL: Record<UbicacionTipo, string> = {
  almacen: "pisos",
  piso: "bloques",
  bloque: "secciones",
  seccion: "sectores",
  sector: "",
};

type TreeNode = Ubicacion & { children: TreeNode[] };

function SectorGrid({
  sectors,
  onEdit,
  onDelete,
  canWrite,
}: {
  sectors: TreeNode[];
  onEdit: (u: Ubicacion) => void;
  onDelete: (u: Ubicacion) => void;
  canWrite: boolean;
}) {
  return (
    <div className="flex flex-wrap gap-1.5 ml-6 mt-1 mb-1">
      {sectors.map((s) => (
        <div key={s.id} className="group/sector relative">
          <Badge
            variant="outline"
            className="text-xs cursor-default hover:bg-accent/10 pr-1"
          >
            <MapPin className="h-3 w-3 mr-1 text-muted-foreground" />
            {s.nombre}
            {canWrite && (
              <span className="ml-1 opacity-0 group-hover/sector:opacity-100 inline-flex gap-0.5 transition-opacity">
                <button onClick={() => onEdit(s)} className="hover:text-foreground text-muted-foreground">
                  <Pencil className="h-3 w-3" />
                </button>
                <button onClick={() => onDelete(s)} className="hover:text-destructive text-muted-foreground">
                  <Trash2 className="h-3 w-3" />
                </button>
              </span>
            )}
          </Badge>
        </div>
      ))}
    </div>
  );
}

function TreeItem({
  node, onEdit, onDelete, onAddChild, canWrite,
}: {
  node: TreeNode;
  onEdit: (u: Ubicacion) => void;
  onDelete: (u: Ubicacion) => void;
  onAddChild: (parentId: string, tipo: UbicacionTipo) => void;
  canWrite: boolean;
}) {
  const [expanded, setExpanded] = useState(false);
  const Icon = TIPO_ICON[node.tipo];
  const childTipo = CHILD_TIPO[node.tipo];
  const hasChildren = node.children.length > 0;
  const isSectionWithSectors = node.tipo === "seccion" && hasChildren;

  return (
    <div>
      <div className="flex items-center gap-2 py-1.5 px-2 rounded-md hover:bg-muted/50 group transition-colors">
        <button
          onClick={() => setExpanded(!expanded)}
          className="h-5 w-5 flex items-center justify-center text-muted-foreground"
          disabled={!hasChildren && !childTipo}
        >
          {hasChildren ? (
            expanded ? <ChevronDown className="h-4 w-4" /> : <ChevronRight className="h-4 w-4" />
          ) : (
            <span className="h-4 w-4" />
          )}
        </button>
        <Icon className="h-4 w-4 text-muted-foreground" />
        <span className="text-sm font-medium flex-1">{node.nombre}</span>
        {hasChildren && !expanded && (
          <Badge variant="secondary" className="text-[10px] px-1.5 py-0 font-normal">
            {node.children.length} {CHILD_LABEL[node.tipo] || "hijos"}
          </Badge>
        )}
        <span className="text-xs text-muted-foreground capitalize hidden sm:inline">
          {UBICACION_TIPOS.find(t => t.value === node.tipo)?.label}
        </span>
        {canWrite && (
          <div className="opacity-0 group-hover:opacity-100 flex gap-1 transition-opacity">
            {childTipo && (
              <Button variant="ghost" size="sm" className="h-6 w-6 p-0" onClick={() => onAddChild(node.id, childTipo)}>
                <Plus className="h-3.5 w-3.5" />
              </Button>
            )}
            <Button variant="ghost" size="sm" className="h-6 w-6 p-0" onClick={() => onEdit(node)}>
              <Pencil className="h-3.5 w-3.5" />
            </Button>
            <Button variant="ghost" size="sm" className="h-6 w-6 p-0 text-destructive" onClick={() => onDelete(node)}>
              <Trash2 className="h-3.5 w-3.5" />
            </Button>
          </div>
        )}
      </div>
      {expanded && hasChildren && (
        isSectionWithSectors ? (
          <SectorGrid sectors={node.children} onEdit={onEdit} onDelete={onDelete} canWrite={canWrite} />
        ) : (
          <div className="ml-6 border-l border-border pl-2">
            {node.children.map((child) => (
              <TreeItem key={child.id} node={child as TreeNode} onEdit={onEdit} onDelete={onDelete} onAddChild={onAddChild} canWrite={canWrite} />
            ))}
          </div>
        )
      )}
    </div>
  );
}

export default function UbicacionesTree() {
  const { hasPermission } = usePermissions();
  const canWrite = hasPermission("ubicaciones", "write");
  const { data: ubicaciones, isLoading } = useUbicaciones();
  const createMutation = useCreateUbicacion();
  const updateMutation = useUpdateUbicacion();
  const deleteMutation = useSoftDeleteUbicacion();

  const [formOpen, setFormOpen] = useState(false);
  const [editingUbicacion, setEditingUbicacion] = useState<Ubicacion | null>(null);
  const [formParentId, setFormParentId] = useState<string | null>(null);
  const [formTipo, setFormTipo] = useState<UbicacionTipo>("almacen");
  const [formNombre, setFormNombre] = useState("");
  const [deleteTarget, setDeleteTarget] = useState<Ubicacion | null>(null);

  const tree = ubicaciones ? buildTree(ubicaciones) : [];

  const openCreate = (parentId: string | null, tipo: UbicacionTipo) => {
    setEditingUbicacion(null);
    setFormParentId(parentId);
    setFormTipo(tipo);
    setFormNombre("");
    setFormOpen(true);
  };

  const openEdit = (u: Ubicacion) => {
    setEditingUbicacion(u);
    setFormParentId(u.parent_id);
    setFormTipo(u.tipo);
    setFormNombre(u.nombre);
    setFormOpen(true);
  };

  const handleSubmit = async () => {
    if (!formNombre.trim()) return;
    if (editingUbicacion) {
      await updateMutation.mutateAsync({ id: editingUbicacion.id, nombre: formNombre.trim() });
    } else {
      await createMutation.mutateAsync({
        nombre: formNombre.trim(),
        tipo: formTipo,
        parent_id: formParentId,
      });
    }
    setFormOpen(false);
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    await deleteMutation.mutateAsync(deleteTarget.id);
    setDeleteTarget(null);
  };

  const isPending = createMutation.isPending || updateMutation.isPending;

  return (
    <div className="space-y-6 animate-fade-in">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-display font-bold text-foreground">Ubicaciones</h1>
          <p className="text-sm text-muted-foreground mt-1">
            Gestiona almacenes, pisos, bloques, secciones y sectores. Solo los sectores pueden asignarse a disfraces.
          </p>
        </div>
        <div className="flex items-center gap-2">
        <BotonDescargar
          titulo="Ubicaciones"
          nombreArchivo="ubicaciones"
          filtros="Ubicaciones activas"
          obtenerFilas={() => filasUbicaciones(ubicaciones ?? [])}
          columnas={[
            { header: "Ubicación", valor: (u: any) => u.path },
            { header: "Tipo", valor: (u: any) => UBICACION_TIPOS.find((t) => t.value === u.tipo)?.label ?? u.tipo },
            { header: "Disfraces asignados", valor: (u: any) => u.cantidad },
          ]}
        />
        {canWrite && (
          <Button onClick={() => openCreate(null, "almacen")}>
            <Plus className="mr-2 h-4 w-4" /> Nuevo Almacén
          </Button>
        )}
        </div>
      </div>

      <div className="rounded-lg border bg-card">
        <ScrollArea className="max-h-[calc(100vh-220px)]">
          <div className="p-4">
            {isLoading ? (
              <div className="space-y-2">
                {Array.from({ length: 3 }).map((_, i) => (
                  <div key={i} className="h-8 w-full animate-pulse rounded bg-muted" />
                ))}
              </div>
            ) : tree.length === 0 ? (
              <div className="text-center py-12 text-muted-foreground">
                <Building2 className="h-8 w-8 mx-auto mb-2" />
                <p>No hay ubicaciones registradas</p>
                <p className="text-xs mt-1">Comienza creando un almacén</p>
              </div>
            ) : (
              <div className="space-y-1">
                {tree.map((node) => (
                  <TreeItem
                    key={node.id}
                    node={node as TreeNode}
                    onEdit={openEdit}
                    onDelete={setDeleteTarget}
                    onAddChild={openCreate}
                    canWrite={canWrite}
                  />
                ))}
              </div>
            )}
          </div>
        </ScrollArea>
      </div>

      {/* Form dialog */}
      <Dialog open={formOpen} onOpenChange={(o) => !o && setFormOpen(false)}>
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle className="font-display">
              {editingUbicacion ? "Editar Ubicación" : `Nuevo ${UBICACION_TIPOS.find(t => t.value === formTipo)?.label}`}
            </DialogTitle>
          </DialogHeader>
          <div className="space-y-4">
            <div>
              <label className="text-sm font-medium">Nombre</label>
              <Input
                placeholder={`Nombre del ${formTipo}...`}
                value={formNombre}
                onChange={(e) => setFormNombre(e.target.value)}
                maxLength={100}
                onKeyDown={(e) => e.key === "Enter" && handleSubmit()}
              />
            </div>
            {!editingUbicacion && (
              <div>
                <label className="text-sm font-medium">Tipo</label>
                <Select value={formTipo} onValueChange={(v) => setFormTipo(v as UbicacionTipo)} disabled>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {UBICACION_TIPOS.map((t) => <SelectItem key={t.value} value={t.value}>{t.label}</SelectItem>)}
                  </SelectContent>
                </Select>
              </div>
            )}
            <div className="flex justify-end gap-3">
              <Button variant="outline" onClick={() => setFormOpen(false)} disabled={isPending}>Cancelar</Button>
              <Button onClick={handleSubmit} disabled={isPending || !formNombre.trim()}>
                {isPending ? "Guardando..." : editingUbicacion ? "Guardar" : "Crear"}
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>

      {/* Delete confirmation */}
      <AlertDialog open={!!deleteTarget} onOpenChange={(o) => !o && setDeleteTarget(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>¿Desactivar "{deleteTarget?.nombre}"?</AlertDialogTitle>
            <AlertDialogDescription>
              La ubicación y sus dependencias quedarán inactivas. Los disfraces asignados mantendrán su referencia actual.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancelar</AlertDialogCancel>
            <AlertDialogAction onClick={handleDelete} className="bg-destructive text-destructive-foreground hover:bg-destructive/90">
              Desactivar
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
