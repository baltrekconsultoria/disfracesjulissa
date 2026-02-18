import { useState, useEffect } from "react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import AppLayout from "@/components/layout/AppLayout";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter, DialogDescription,
} from "@/components/ui/dialog";
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from "@/components/ui/select";
import {
  Table, TableBody, TableCell, TableHead, TableHeader, TableRow,
} from "@/components/ui/table";
import { UserPlus, Pencil, UserX, UserCheck } from "lucide-react";
import { useToast } from "@/hooks/use-toast";

interface UserRow {
  id: string;
  dni: string;
  nombre_completo: string;
  activo: boolean;
  role: string;
}

export default function Usuarios() {
  const { session } = useAuth();
  const { toast } = useToast();
  const [users, setUsers] = useState<UserRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editUser, setEditUser] = useState<UserRow | null>(null);

  // Form state
  const [formDni, setFormDni] = useState("");
  const [formNombre, setFormNombre] = useState("");
  const [formPassword, setFormPassword] = useState("");
  const [formRole, setFormRole] = useState<string>("usuario");
  const [submitting, setSubmitting] = useState(false);

  const fetchUsers = async () => {
    setLoading(true);
    const { data: profiles } = await supabase.from("profiles").select("*");
    const { data: roles } = await supabase.from("user_roles").select("*");

    if (profiles && roles) {
      const mapped: UserRow[] = profiles.map((p: any) => {
        const r = roles.find((r: any) => r.user_id === p.id);
        return {
          id: p.id,
          dni: p.dni,
          nombre_completo: p.nombre_completo,
          activo: p.activo,
          role: r?.role ?? "usuario",
        };
      });
      setUsers(mapped);
    }
    setLoading(false);
  };

  useEffect(() => {
    fetchUsers();
  }, []);

  const openCreate = () => {
    setEditUser(null);
    setFormDni("");
    setFormNombre("");
    setFormPassword("");
    setFormRole("usuario");
    setDialogOpen(true);
  };

  const openEdit = (u: UserRow) => {
    setEditUser(u);
    setFormDni(u.dni);
    setFormNombre(u.nombre_completo);
    setFormPassword("");
    setFormRole(u.role);
    setDialogOpen(true);
  };

  const handleSubmit = async () => {
    // Validaciones frontend
    if (!editUser) {
      if (!/^\d{7,8}$/.test(formDni)) {
        toast({ title: "Error", description: "El DNI debe tener 7 u 8 dígitos numéricos", variant: "destructive" });
        return;
      }
      if (!formNombre.trim()) {
        toast({ title: "Error", description: "El nombre es obligatorio", variant: "destructive" });
        return;
      }
      if (formPassword.length < 6) {
        toast({ title: "Error", description: "La contraseña debe tener al menos 6 caracteres", variant: "destructive" });
        return;
      }
    } else {
      if (!formNombre.trim()) {
        toast({ title: "Error", description: "El nombre es obligatorio", variant: "destructive" });
        return;
      }
      if (formPassword && formPassword.length < 6) {
        toast({ title: "Error", description: "La contraseña debe tener al menos 6 caracteres", variant: "destructive" });
        return;
      }
    }

    setSubmitting(true);
    try {
      if (editUser) {
        // Update
        const body: any = { user_id: editUser.id, nombre_completo: formNombre, role: formRole };
        if (formPassword) body.password = formPassword;

        const { data, error } = await supabase.functions.invoke("admin-update-user", {
          body,
        });
        if (error) throw error;
        if (data?.error) throw new Error(data.error);

        toast({ title: "Usuario actualizado" });
      } else {
        // Create
        const { data, error } = await supabase.functions.invoke("admin-create-user", {
          body: { dni: formDni, nombre_completo: formNombre, password: formPassword, role: formRole },
        });
        if (error) throw error;
        if (data?.error) throw new Error(data.error);

        toast({ title: "Usuario creado correctamente" });
      }

      setDialogOpen(false);
      await fetchUsers();
    } catch (err: any) {
      toast({ title: "Error", description: err.message, variant: "destructive" });
    } finally {
      setSubmitting(false);
    }
  };

  const toggleActivo = async (u: UserRow) => {
    try {
      const { data, error } = await supabase.functions.invoke("admin-update-user", {
        body: { user_id: u.id, activo: !u.activo },
      });
      if (error) throw error;
      if (data?.error) throw new Error(data.error);

      toast({ title: u.activo ? "Usuario desactivado" : "Usuario activado" });
      await fetchUsers();
    } catch (err: any) {
      toast({ title: "Error", description: err.message, variant: "destructive" });
    }
  };

  return (
    <AppLayout>
      <div className="space-y-6">
        <div className="flex items-center justify-between">
          <div>
            <h1 className="text-2xl font-bold text-foreground">Gestión de Usuarios</h1>
            <p className="text-sm text-muted-foreground">Crear, editar y gestionar accesos al sistema</p>
          </div>
          <Button onClick={openCreate}>
            <UserPlus className="h-4 w-4" />
            Nuevo Usuario
          </Button>
        </div>

        <Card>
          <CardContent className="p-0">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>DNI</TableHead>
                  <TableHead>Nombre</TableHead>
                  <TableHead>Rol</TableHead>
                  <TableHead>Estado</TableHead>
                  <TableHead className="text-right">Acciones</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {loading ? (
                  <TableRow>
                    <TableCell colSpan={5} className="text-center py-8 text-muted-foreground">
                      Cargando...
                    </TableCell>
                  </TableRow>
                ) : users.length === 0 ? (
                  <TableRow>
                    <TableCell colSpan={5} className="text-center py-8 text-muted-foreground">
                      No hay usuarios
                    </TableCell>
                  </TableRow>
                ) : (
                  users.map((u) => (
                    <TableRow key={u.id} className={!u.activo ? "opacity-50" : ""}>
                      <TableCell className="font-mono">{u.dni}</TableCell>
                      <TableCell>{u.nombre_completo}</TableCell>
                      <TableCell>
                        <Badge variant={u.role === "admin" ? "default" : "secondary"}>
                          {u.role === "admin" ? "Administrador" : "Usuario"}
                        </Badge>
                      </TableCell>
                      <TableCell>
                        <Badge variant={u.activo ? "outline" : "destructive"}>
                          {u.activo ? "Activo" : "Inactivo"}
                        </Badge>
                      </TableCell>
                      <TableCell className="text-right space-x-1">
                        <Button size="sm" variant="ghost" onClick={() => openEdit(u)}>
                          <Pencil className="h-3.5 w-3.5" />
                        </Button>
                        <Button
                          size="sm"
                          variant="ghost"
                          onClick={() => toggleActivo(u)}
                        >
                          {u.activo ? (
                            <UserX className="h-3.5 w-3.5 text-destructive" />
                          ) : (
                            <UserCheck className="h-3.5 w-3.5 text-success" />
                          )}
                        </Button>
                      </TableCell>
                    </TableRow>
                  ))
                )}
              </TableBody>
            </Table>
          </CardContent>
        </Card>
      </div>

      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{editUser ? "Editar Usuario" : "Nuevo Usuario"}</DialogTitle>
            <DialogDescription>
              {editUser ? "Modificá los datos del usuario" : "Completá los datos para crear un nuevo usuario"}
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4">
            <div className="space-y-2">
              <Label>DNI</Label>
              <Input
                value={formDni}
                onChange={(e) => setFormDni(e.target.value.replace(/\D/g, ""))}
                maxLength={8}
                disabled={!!editUser}
                placeholder="12345678"
                inputMode="numeric"
              />
            </div>
            <div className="space-y-2">
              <Label>Nombre completo</Label>
              <Input
                value={formNombre}
                onChange={(e) => setFormNombre(e.target.value.toUpperCase())}
                placeholder="Juan Pérez"
              />
            </div>
            <div className="space-y-2">
              <Label>{editUser ? "Nueva contraseña (dejar vacío para no cambiar)" : "Contraseña"}</Label>
              <Input
                type="password"
                value={formPassword}
                onChange={(e) => setFormPassword(e.target.value)}
                placeholder="••••••"
              />
            </div>
            <div className="space-y-2">
              <Label>Rol</Label>
              <Select value={formRole} onValueChange={setFormRole}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="usuario">Usuario</SelectItem>
                  <SelectItem value="admin">Administrador</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setDialogOpen(false)}>
              Cancelar
            </Button>
            <Button onClick={handleSubmit} disabled={submitting}>
              {submitting ? "Guardando..." : editUser ? "Guardar Cambios" : "Crear Usuario"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </AppLayout>
  );
}
