import { useState } from "react";
import { usePermissions } from "@/hooks/usePermissions";
import { useUsers, useRoles, type UserRow } from "@/hooks/useUsers";
import { useUpdateUser } from "@/hooks/useUsers";
import AppLayout from "@/components/layout/AppLayout";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { UserPlus, Pencil, UserX, UserCheck, KeyRound, Search } from "lucide-react";
import UserForm from "@/components/usuarios/UserForm";
import ResetPasswordDialog from "@/components/usuarios/ResetPasswordDialog";

export default function Usuarios() {
  const { data: users = [], isLoading } = useUsers();
  const { data: roles = [] } = useRoles();
  const { hasPermission } = usePermissions();
  const canWrite = hasPermission("usuarios", "write");
  const updateMutation = useUpdateUser();

  const [search, setSearch] = useState("");
  const [filterEstado, setFilterEstado] = useState<string>("todos");
  const [filterRol, setFilterRol] = useState<string>("todos");

  const [formOpen, setFormOpen] = useState(false);
  const [editUser, setEditUser] = useState<UserRow | null>(null);

  const [resetOpen, setResetOpen] = useState(false);
  const [resetUser, setResetUser] = useState<{ id: string; name: string } | null>(null);

  const openCreate = () => {
    setEditUser(null);
    setFormOpen(true);
  };

  const openEdit = (u: UserRow) => {
    setEditUser(u);
    setFormOpen(true);
  };

  const openReset = (u: UserRow) => {
    setResetUser({ id: u.id, name: u.nombre_completo });
    setResetOpen(true);
  };

  const toggleActivo = async (u: UserRow) => {
    await updateMutation.mutateAsync({
      user_id: u.id,
      activo: !u.activo,
    });
  };

  // Filtering
  const filtered = users.filter((u) => {
    const matchSearch =
      !search ||
      u.nombre_completo.toLowerCase().includes(search.toLowerCase()) ||
      u.dni.includes(search);
    const matchEstado =
      filterEstado === "todos" ||
      (filterEstado === "activo" && u.activo) ||
      (filterEstado === "inactivo" && !u.activo);
    const matchRol =
      filterRol === "todos" || u.role_id === filterRol;
    return matchSearch && matchEstado && matchRol;
  });

  // Find role name helper
  const getRoleName = (roleId: string | null) => {
    if (!roleId) return null;
    const r = roles.find((r: any) => r.id === roleId);
    return r?.nombre ?? null;
  };

  return (
    <AppLayout>
      <div className="space-y-6">
        <div className="flex items-center justify-between">
          <div>
            <h1 className="text-2xl font-bold text-foreground">
              Gestión de Usuarios
            </h1>
            <p className="text-sm text-muted-foreground">
              Crear, editar y gestionar accesos al sistema
            </p>
          </div>
          {canWrite && (
            <Button onClick={openCreate}>
              <UserPlus className="h-4 w-4" />
              Nuevo Usuario
            </Button>
          )}
        </div>

        {/* Filters */}
        <div className="flex flex-wrap gap-3">
          <div className="relative flex-1 min-w-[200px]">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
            <Input
              placeholder="Buscar por nombre o DNI..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="pl-9"
            />
          </div>
          <Select value={filterEstado} onValueChange={setFilterEstado}>
            <SelectTrigger className="w-[140px]">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="todos">Todos</SelectItem>
              <SelectItem value="activo">Activos</SelectItem>
              <SelectItem value="inactivo">Inactivos</SelectItem>
            </SelectContent>
          </Select>
          <Select value={filterRol} onValueChange={setFilterRol}>
            <SelectTrigger className="w-[180px]">
              <SelectValue placeholder="Perfil" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="todos">Todos los perfiles</SelectItem>
              {roles.map((r: any) => (
                <SelectItem key={r.id} value={r.id}>
                  {r.nombre}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        {/* Table */}
        <Card>
          <CardContent className="p-0">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>DNI</TableHead>
                  <TableHead>Nombre</TableHead>
                  <TableHead className="hidden md:table-cell">Celular</TableHead>
                  <TableHead>Perfil</TableHead>
                  <TableHead>Estado</TableHead>
                  <TableHead className="text-right">Acciones</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {isLoading ? (
                  <TableRow>
                    <TableCell
                      colSpan={6}
                      className="text-center py-8 text-muted-foreground"
                    >
                      Cargando...
                    </TableCell>
                  </TableRow>
                ) : filtered.length === 0 ? (
                  <TableRow>
                    <TableCell
                      colSpan={6}
                      className="text-center py-8 text-muted-foreground"
                    >
                      No hay usuarios
                    </TableCell>
                  </TableRow>
                ) : (
                  filtered.map((u) => (
                    <TableRow
                      key={u.id}
                      className={!u.activo ? "opacity-50" : ""}
                    >
                      <TableCell className="font-mono">{u.dni}</TableCell>
                      <TableCell>{u.nombre_completo}</TableCell>
                      <TableCell className="hidden md:table-cell">
                        {u.celular || "—"}
                      </TableCell>
                      <TableCell>
                        <Badge variant="secondary">
                          {getRoleName(u.role_id) ||
                            (u.role === "admin"
                              ? "Administrador"
                              : "Usuario")}
                        </Badge>
                      </TableCell>
                      <TableCell>
                        <Badge
                          variant={u.activo ? "outline" : "destructive"}
                        >
                          {u.activo ? "Activo" : "Inactivo"}
                        </Badge>
                      </TableCell>
                      <TableCell className="text-right space-x-1">
                        {canWrite && (
                          <>
                            <Button
                              size="sm"
                              variant="ghost"
                              onClick={() => openEdit(u)}
                              title="Editar"
                            >
                              <Pencil className="h-3.5 w-3.5" />
                            </Button>
                            <Button
                              size="sm"
                              variant="ghost"
                              onClick={() => openReset(u)}
                              title="Resetear contraseña"
                            >
                              <KeyRound className="h-3.5 w-3.5" />
                            </Button>
                            <Button
                              size="sm"
                              variant="ghost"
                              onClick={() => toggleActivo(u)}
                              title={u.activo ? "Desactivar" : "Reactivar"}
                            >
                              {u.activo ? (
                                <UserX className="h-3.5 w-3.5 text-destructive" />
                              ) : (
                                <UserCheck className="h-3.5 w-3.5 text-primary" />
                              )}
                            </Button>
                          </>
                        )}
                      </TableCell>
                    </TableRow>
                  ))
                )}
              </TableBody>
            </Table>
          </CardContent>
        </Card>
      </div>

      <UserForm
        open={formOpen}
        onOpenChange={setFormOpen}
        editUser={editUser}
      />

      {resetUser && (
        <ResetPasswordDialog
          open={resetOpen}
          onOpenChange={setResetOpen}
          userId={resetUser.id}
          userName={resetUser.name}
        />
      )}
    </AppLayout>
  );
}
