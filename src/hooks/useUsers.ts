import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useToast } from "@/hooks/use-toast";

export interface UserRow {
  id: string;
  dni: string;
  nombre_completo: string;
  apellidos: string | null;
  celular: string | null;
  activo: boolean;
  role: string;
  role_id: string | null;
  role_nombre: string | null;
  almacen_operativo_id: string | null;
  permission_ids: string[];
}

export function useUsers() {
  return useQuery({
    queryKey: ["users"],
    queryFn: async (): Promise<UserRow[]> => {
      const [profilesRes, rolesRes, userPermsRes] = await Promise.all([
        supabase.from("profiles").select("*"),
        supabase.from("user_roles").select("*"),
        supabase.from("user_permissions").select("*"),
      ]);

      const profiles = profilesRes.data ?? [];
      const userRoles = rolesRes.data ?? [];
      const userPerms = userPermsRes.data ?? [];

      return profiles.map((p: any) => {
        const r = userRoles.find((r: any) => r.user_id === p.id);
        const perms = userPerms
          .filter((up: any) => up.user_id === p.id)
          .map((up: any) => up.permission_id);

        return {
          id: p.id,
          dni: p.dni,
          nombre_completo: p.nombre_completo,
          apellidos: p.apellidos ?? null,
          celular: p.celular ?? null,
          activo: p.activo,
          role: r?.role ?? "usuario",
          role_id: p.role_id ?? null,
          role_nombre: null,
          almacen_operativo_id: p.almacen_operativo_id ?? null,
          permission_ids: perms,
        };
      });
    },
  });
}

export function useRoles() {
  return useQuery({
    queryKey: ["roles"],
    queryFn: async () => {
      const { data } = await supabase.from("roles").select("*").order("nombre");
      return data ?? [];
    },
  });
}

export function usePermissionsCatalog() {
  return useQuery({
    queryKey: ["permissions-catalog"],
    queryFn: async () => {
      const { data } = await supabase.from("permissions").select("*").order("module");
      return data ?? [];
    },
  });
}

export function useRolePermissions(roleId: string | null) {
  return useQuery({
    queryKey: ["role-permissions", roleId],
    enabled: !!roleId,
    queryFn: async () => {
      const { data } = await supabase
        .from("role_permissions")
        .select("permission_id")
        .eq("role_id", roleId!);
      return (data ?? []).map((rp: any) => rp.permission_id as string);
    },
  });
}

export function useCreateUser() {
  const queryClient = useQueryClient();
  const { toast } = useToast();

  return useMutation({
    mutationFn: async (body: {
      dni: string;
      nombres: string;
      apellidos: string;
      celular: string;
      password: string;
      role_id: string;
      permission_ids: string[];
    }) => {
      const { data, error } = await supabase.functions.invoke("admin-create-user", { body });
      if (error) throw error;
      if (data?.error) throw new Error(data.error);
      return data;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["users"] });
      queryClient.invalidateQueries({ queryKey: ["user-permissions"] });
      toast({ title: "Usuario creado correctamente" });
    },
    onError: (err: any) => {
      toast({ title: "Error", description: err.message, variant: "destructive" });
    },
  });
}

export function useUpdateUser() {
  const queryClient = useQueryClient();
  const { toast } = useToast();

  return useMutation({
    mutationFn: async (body: Record<string, unknown>) => {
      const { data, error } = await supabase.functions.invoke("admin-update-user", { body });
      if (error) throw error;
      if (data?.error) throw new Error(data.error);
      return data;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["users"] });
      queryClient.invalidateQueries({ queryKey: ["user-permissions"] });
      toast({ title: "Usuario actualizado" });
    },
    onError: (err: any) => {
      toast({ title: "Error", description: err.message, variant: "destructive" });
    },
  });
}

export function useResetPassword() {
  const { toast } = useToast();

  return useMutation({
    mutationFn: async (body: { user_id: string; new_password: string }) => {
      const { data, error } = await supabase.functions.invoke("admin-reset-password", { body });
      if (error) throw error;
      if (data?.error) throw new Error(data.error);
      return data;
    },
    onSuccess: () => {
      toast({ title: "Contraseña actualizada correctamente" });
    },
    onError: (err: any) => {
      toast({ title: "Error", description: err.message, variant: "destructive" });
    },
  });
}
