

## Plan: Modulo de Administracion de Usuarios con Permisos Granulares

### Resumen

Reemplazar el sistema actual de roles simples (admin/usuario) por un sistema de permisos granulares por modulo con acciones read/write, perfiles predefinidos, y campos de usuario expandidos (nombres, apellidos, celular).

### Fase 1: Base de datos (Migraciones)

**Migracion 1 — Expandir profiles + crear tablas de permisos:**

```sql
-- 1. Expandir profiles: agregar apellidos, celular
ALTER TABLE profiles ADD COLUMN apellidos text;
ALTER TABLE profiles ADD COLUMN celular text;
-- Renombrar nombre_completo conceptualmente, pero mantenerlo por compatibilidad

-- 2. Crear tabla roles (perfiles predefinidos)
CREATE TABLE public.roles (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  nombre text NOT NULL UNIQUE,
  descripcion text,
  es_sistema boolean DEFAULT true,
  created_at timestamptz DEFAULT now()
);
ALTER TABLE public.roles ENABLE ROW LEVEL SECURITY;
-- RLS: authenticated can SELECT, admin can INSERT/UPDATE

-- 3. Crear tabla permissions (modulo + accion)
CREATE TABLE public.permissions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  module text NOT NULL,
  action text NOT NULL CHECK (action IN ('read', 'write')),
  UNIQUE(module, action)
);
ALTER TABLE public.permissions ENABLE ROW LEVEL SECURITY;

-- 4. Crear tabla role_permissions
CREATE TABLE public.role_permissions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  role_id uuid REFERENCES public.roles(id) ON DELETE CASCADE NOT NULL,
  permission_id uuid REFERENCES public.permissions(id) ON DELETE CASCADE NOT NULL,
  UNIQUE(role_id, permission_id)
);
ALTER TABLE public.role_permissions ENABLE ROW LEVEL SECURITY;

-- 5. Crear tabla user_permissions (override por usuario)
CREATE TABLE public.user_permissions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL,
  permission_id uuid REFERENCES public.permissions(id) ON DELETE CASCADE NOT NULL,
  UNIQUE(user_id, permission_id)
);
ALTER TABLE public.user_permissions ENABLE ROW LEVEL SECURITY;

-- 6. Agregar role_id a profiles para vincular perfil predefinido
ALTER TABLE profiles ADD COLUMN role_id uuid REFERENCES public.roles(id);

-- 7. Insertar permissions para todos los modulos
INSERT INTO permissions (module, action) VALUES
  ('inventario','read'),('inventario','write'),
  ('ubicaciones','read'),('ubicaciones','write'),
  ('movimientos','read'),('movimientos','write'),
  ('recepcion','read'),('recepcion','write'),
  ('lavanderia','read'),('lavanderia','write'),
  ('taller','read'),('taller','write'),
  ('usuarios','read'),('usuarios','write');

-- 8. Insertar roles predefinidos + sus permisos
INSERT INTO roles (nombre, descripcion) VALUES
  ('Recepción','Gestiona recepción de disfraces'),
  ('Lavandería','Gestiona lavado de disfraces'),
  ('Taller','Gestiona reparaciones'),
  ('Almacén','Gestiona inventario y ubicaciones'),
  ('Administración','Acceso total al sistema');

-- 9. Asignar permisos a cada rol (via inserts a role_permissions)
-- Administración: todos los permisos
-- Almacén: inventario r/w, ubicaciones r/w, movimientos r/w
-- Recepción: recepcion r/w, inventario read, movimientos read
-- Lavandería: lavanderia r/w, inventario read
-- Taller: taller r/w, inventario read
```

**RLS policies:** Authenticated can SELECT en permissions, roles, role_permissions, user_permissions. Solo admin puede INSERT/UPDATE/DELETE en role_permissions y user_permissions.

### Fase 2: Edge Functions (actualizar)

**`admin-create-user`**: Aceptar campos `nombres`, `apellidos`, `celular`, `role_id`, `permissions[]`. Insertar en profiles con los campos nuevos y en user_permissions.

**`admin-update-user`**: Aceptar `role_id`, `permissions[]`, `nombres`, `apellidos`, `celular`. Sincronizar user_permissions (delete + insert). Mantener nombre_completo como concatenacion de nombres + apellidos.

**`admin-reset-password`**: Nueva edge function que recibe `user_id` y `new_password`, valida admin, y llama `adminClient.auth.admin.updateUserById`.

### Fase 3: Hook `usePermissions`

Nuevo hook que:
- Carga los permisos efectivos del usuario actual (union de role_permissions via profile.role_id + user_permissions)
- Expone `hasPermission(module, action)` y `canAccess(module)`
- Se usa en ProtectedRoute y AppSidebar

```typescript
// Ejemplo de API
const { hasPermission, canAccess, loading } = usePermissions();
hasPermission('inventario', 'write'); // true/false
canAccess('lavanderia'); // true si tiene read o write
```

### Fase 4: Hook `useUsers` (refactorizar)

Reemplazar la logica inline de `Usuarios.tsx` con un hook React Query:
- `useUsers()` — lista usuarios con roles y permisos
- `useCreateUser()` — mutation
- `useUpdateUser()` — mutation
- `useResetPassword()` — mutation
- Queries para roles y permissions catalogo

### Fase 5: UI del modulo Usuarios

**Pantalla principal — Lista de usuarios:**
- Tabla con columnas: DNI, Nombres, Apellidos, Celular, Perfil, Estado
- Busqueda por nombre/DNI
- Filtros: activo/inactivo, perfil (rol)
- Botones: Nuevo Usuario, y por fila: Editar, Baja/Reactivar, Reset Password

**Formulario crear/editar — Dialog o pagina completa con secciones:**

1. **Datos personales**: inputs para nombres, apellidos, DNI (solo creacion), celular, password
2. **Perfil**: Select con los 5 perfiles predefinidos. Al seleccionar, carga automaticamente sus permisos
3. **Matriz de permisos**: Tabla con checkboxes

```text
| Modulo      | Acceso | Ver | Editar |
|-------------|--------|-----|--------|
| Inventario  |  [x]   | [x] |  [x]  |
| Ubicaciones |  [x]   | [x] |  [ ]  |
| Lavandería  |  [ ]   | [ ] |  [ ]  |
```

Logica de checkboxes:
- Desmarcar "Acceso" → desmarca Ver y Editar
- Marcar "Editar" → marca automaticamente "Ver"
- Desmarcar "Ver" → desmarca "Editar"

**Dialog de reset password**: Confirmacion + input de nueva contraseña.

### Fase 6: Proteccion de rutas y sidebar

**`ProtectedRoute`**: Agregar prop `requiredModule` y `requiredAction`. Verificar con `usePermissions`.

**`AppSidebar`**: Filtrar NAV_ITEMS segun `canAccess(module)`. Reemplazar `adminOnly` por verificacion de permisos.

**Componente `WriteGuard`**: Wrapper que oculta/deshabilita botones de accion si el usuario solo tiene read.

### Archivos a crear/modificar

| Archivo | Accion |
|---------|--------|
| Migracion SQL | Crear |
| `supabase/functions/admin-create-user/index.ts` | Modificar |
| `supabase/functions/admin-update-user/index.ts` | Modificar |
| `supabase/functions/admin-reset-password/index.ts` | Crear |
| `supabase/config.toml` | Agregar reset-password fn |
| `src/hooks/usePermissions.ts` | Crear |
| `src/hooks/useUsers.ts` | Crear (refactorizar desde Usuarios.tsx) |
| `src/hooks/useAuth.ts` | Modificar (integrar permisos) |
| `src/pages/Usuarios.tsx` | Reescribir completo |
| `src/components/usuarios/UserForm.tsx` | Crear |
| `src/components/usuarios/PermissionsMatrix.tsx` | Crear |
| `src/components/usuarios/ResetPasswordDialog.tsx` | Crear |
| `src/components/auth/ProtectedRoute.tsx` | Modificar |
| `src/components/auth/WriteGuard.tsx` | Crear |
| `src/components/layout/AppSidebar.tsx` | Modificar |
| `src/lib/constants.ts` | Agregar MODULES constant |

### Compatibilidad

- La tabla `user_roles` existente se mantiene para compatibilidad con el enum `app_role` (admin/usuario). Los admins actuales recibiran automaticamente el perfil "Administracion" con todos los permisos.
- `nombre_completo` se mantiene en profiles como campo calculado (nombres + " " + apellidos) para no romper referencias existentes.

