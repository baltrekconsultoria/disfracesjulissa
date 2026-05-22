import { useState, useEffect } from "react";
import { Eye, EyeOff } from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Separator } from "@/components/ui/separator";
import PermissionsMatrix from "./PermissionsMatrix";
import {
  useRoles,
  usePermissionsCatalog,
  useRolePermissions,
  useCreateUser,
  useUpdateUser,
  type UserRow,
} from "@/hooks/useUsers";
import { useUbicaciones } from "@/hooks/useUbicaciones";
import { getAlmacenesRaiz } from "@/lib/almacenes";
import { supabase } from "@/integrations/supabase/client";
import { toast } from "sonner";

interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  editUser: UserRow | null;
}

export default function UserForm({ open, onOpenChange, editUser }: Props) {
  const { data: roles = [] } = useRoles();
  const { data: allPermissions = [] } = usePermissionsCatalog();
  const { data: ubicaciones = [] } = useUbicaciones();
  const almacenes = getAlmacenesRaiz(ubicaciones);
  const createMutation = useCreateUser();
  const updateMutation = useUpdateUser();

  const [nombres, setNombres] = useState("");
  const [apellidos, setApellidos] = useState("");
  const [dni, setDni] = useState("");
  const [celular, setCelular] = useState("");
  const [password, setPassword] = useState("");
  const [roleId, setRoleId] = useState<string>("");
  const [almacenOperativoId, setAlmacenOperativoId] = useState<string>("");
  const [permissionIds, setPermissionIds] = useState<string[]>([]);
  const [useCustomPerms, setUseCustomPerms] = useState(false);
  const [showPassword, setShowPassword] = useState(false);

  // Load role permissions when role changes
  const { data: rolePermIds = [] } = useRolePermissions(roleId || null);

  // Initialize form when editing
  useEffect(() => {
    if (editUser) {
      const parts = editUser.nombre_completo?.split(" ") ?? [];
      setNombres(editUser.apellidos ? editUser.nombre_completo.replace(` ${editUser.apellidos}`, "") : parts[0] || "");
      setApellidos(editUser.apellidos || parts.slice(1).join(" ") || "");
      setDni(editUser.dni);
      setCelular(editUser.celular || "");
      setPassword("");
      setRoleId(editUser.role_id || "");
      setAlmacenOperativoId((editUser as any).almacen_operativo_id || "");
      const hasCustom = editUser.permission_ids.length > 0;
      setUseCustomPerms(hasCustom);
      setPermissionIds(hasCustom ? editUser.permission_ids : []);
    } else {
      setNombres("");
      setApellidos("");
      setDni("");
      setCelular("");
      setPassword("");
      setRoleId("");
      setAlmacenOperativoId("");
      setPermissionIds([]);
      setUseCustomPerms(false);
    }
  }, [editUser, open]);

  // When role changes and not using custom perms, sync from role
  useEffect(() => {
    if (!useCustomPerms && rolePermIds.length > 0) {
      setPermissionIds(rolePermIds);
    }
  }, [rolePermIds, useCustomPerms]);

  const effectivePermIds = useCustomPerms ? permissionIds : rolePermIds;

  const handleSubmit = async () => {
    let targetUserId = editUser?.id;
    if (editUser) {
      await updateMutation.mutateAsync({
        user_id: editUser.id,
        nombres,
        apellidos,
        celular,
        role_id: roleId || undefined,
        permission_ids: useCustomPerms ? permissionIds : undefined,
        ...(password ? { password } : {}),
      });
    } else {
      const created: any = await createMutation.mutateAsync({
        dni,
        nombres,
        apellidos,
        celular,
        password,
        role_id: roleId,
        permission_ids: useCustomPerms ? permissionIds : [],
      });
      targetUserId = created?.user_id ?? created?.id ?? created?.user?.id;
    }

    // Persist almacén operativo directly on profiles (admin RLS allows it)
    if (targetUserId) {
      const { error } = await supabase
        .from("profiles")
        .update({ almacen_operativo_id: almacenOperativoId || null } as any)
        .eq("id", targetUserId);
      if (error) toast.error("Almacén operativo: " + error.message);
    }

    onOpenChange(false);
  };

  const isPending = createMutation.isPending || updateMutation.isPending;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>
            {editUser ? "Editar Usuario" : "Nuevo Usuario"}
          </DialogTitle>
          <DialogDescription>
            {editUser
              ? "Modificá los datos del usuario"
              : "Completá los datos para crear un nuevo usuario"}
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-6">
          {/* Section 1: Personal Data */}
          <div>
            <h3 className="text-sm font-semibold text-foreground mb-3">
              Datos Personales
            </h3>
            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-2">
                <Label>Nombres *</Label>
                <Input
                  value={nombres}
                  onChange={(e) => setNombres(e.target.value.toUpperCase())}
                  placeholder="Juan"
                />
              </div>
              <div className="space-y-2">
                <Label>Apellidos *</Label>
                <Input
                  value={apellidos}
                  onChange={(e) => setApellidos(e.target.value.toUpperCase())}
                  placeholder="Pérez"
                />
              </div>
              <div className="space-y-2">
                <Label>DNI *</Label>
                <Input
                  value={dni}
                  onChange={(e) => setDni(e.target.value.replace(/\D/g, ""))}
                  maxLength={8}
                  disabled={!!editUser}
                  placeholder="12345678"
                  inputMode="numeric"
                />
              </div>
              <div className="space-y-2">
                <Label>Celular</Label>
                <Input
                  value={celular}
                  onChange={(e) => setCelular(e.target.value.replace(/\D/g, ""))}
                  placeholder="987654321"
                  inputMode="numeric"
                />
              </div>
              <div className="col-span-2 space-y-2">
                <Label>
                  {editUser
                    ? "Nueva contraseña (vacío = sin cambio)"
                    : "Contraseña *"}
                </Label>
                <div className="relative">
                  <Input
                    type={showPassword ? "text" : "password"}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Mínimo 6 caracteres"
                    className="pr-10"
                  />
                  <button
                    type="button"
                    className="absolute right-2 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground transition-colors"
                    onClick={() => setShowPassword(!showPassword)}
                    tabIndex={-1}
                  >
                    {showPassword ? <EyeOff size={18} /> : <Eye size={18} />}
                  </button>
                </div>
              </div>
            </div>
          </div>

          <Separator />

          {/* Section 2: Role */}
          <div>
            <h3 className="text-sm font-semibold text-foreground mb-3">
              Perfil / Rol
            </h3>
            <Select value={roleId} onValueChange={(v) => { setRoleId(v); setUseCustomPerms(false); }}>
              <SelectTrigger>
                <SelectValue placeholder="Seleccionar perfil" />
              </SelectTrigger>
              <SelectContent>
                {roles.map((r: any) => (
                  <SelectItem key={r.id} value={r.id}>
                    {r.nombre}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <Separator />

          {/* Almacén operativo */}
          <div>
            <h3 className="text-sm font-semibold text-foreground mb-1">Almacén operativo</h3>
            <p className="text-xs text-muted-foreground mb-3">
              Almacén físico donde opera el usuario. Obligatorio para generar contratos y traslados.
            </p>
            <Select value={almacenOperativoId || "none"} onValueChange={(v) => setAlmacenOperativoId(v === "none" ? "" : v)}>
              <SelectTrigger>
                <SelectValue placeholder="Sin asignar" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="none">Sin asignar</SelectItem>
                {almacenes.map((a) => (
                  <SelectItem key={a.id} value={a.id}>{a.nombre}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <Separator />

          {/* Section 3: Permissions Matrix */}
          <div>
            <div className="flex items-center justify-between mb-3">
              <h3 className="text-sm font-semibold text-foreground">
                Permisos por Módulo
              </h3>
              {roleId && (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => {
                    if (useCustomPerms) {
                      setUseCustomPerms(false);
                      setPermissionIds(rolePermIds);
                    } else {
                      setUseCustomPerms(true);
                      setPermissionIds([...rolePermIds]);
                    }
                  }}
                >
                  {useCustomPerms
                    ? "Usar permisos del perfil"
                    : "Personalizar permisos"}
                </Button>
              )}
            </div>
            <PermissionsMatrix
              allPermissions={allPermissions}
              selectedIds={effectivePermIds}
              onChange={(ids) => {
                setUseCustomPerms(true);
                setPermissionIds(ids);
              }}
              disabled={!useCustomPerms && !!roleId}
            />
          </div>
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Cancelar
          </Button>
          <Button
            onClick={handleSubmit}
            disabled={
              isPending ||
              !nombres.trim() ||
              !apellidos.trim() ||
              (!editUser && !dni) ||
              (!editUser && password.length < 6)
            }
          >
            {isPending
              ? "Guardando..."
              : editUser
              ? "Guardar Cambios"
              : "Crear Usuario"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
