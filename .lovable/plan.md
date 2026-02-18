

# Plan: Sistema de Autenticacion con DNI y Gestion de Usuarios

## Resumen

Se implementara un sistema completo de autenticacion donde los usuarios inician sesion con su numero de DNI como identificador y una contrasena. Existira un rol de administrador que podra crear, modificar y dar de baja usuarios. Todas las rutas quedaran protegidas.

## Arquitectura de seguridad

```text
+-------------------+       +------------------+       +------------------+
| Login (DNI + pwd) | ----> | Supabase Auth    | ----> | Rutas protegidas |
+-------------------+       | (email = DNI@app)|       +------------------+
                            +------------------+
                                    |
                            +------------------+
                            | profiles (nombre,|
                            | dni, activo)     |
                            +------------------+
                                    |
                            +------------------+
                            | user_roles       |
                            | (user_id, role)  |
                            +------------------+
```

## Flujo de usuario

1. El usuario accede a la app y ve la pantalla de login (DNI + contrasena).
2. Si las credenciales son validas, entra al sistema.
3. Si es administrador, ve un enlace adicional "Usuarios" en el sidebar.
4. En la seccion Usuarios, el admin puede crear nuevos usuarios (DNI + nombre + contrasena temporal), editar datos, cambiar roles y desactivar cuentas.
5. Los usuarios no admin solo ven el inventario y ubicaciones.

## Detalles tecnicos

### 1. Migracion de base de datos

**Tabla `profiles`:**
- `id` UUID PK referencia a `auth.users(id)` ON DELETE CASCADE
- `dni` TEXT NOT NULL UNIQUE (numero de documento)
- `nombre_completo` TEXT NOT NULL
- `activo` BOOLEAN DEFAULT true
- `created_at`, `updated_at` timestamps

**Tipo enum `app_role`:**
- Valores: `admin`, `usuario`

**Tabla `user_roles`:**
- `id` UUID PK
- `user_id` UUID FK a `auth.users(id)` ON DELETE CASCADE
- `role` app_role NOT NULL
- UNIQUE(user_id, role)

**Funcion `has_role`** (SECURITY DEFINER) para verificar roles sin recursion en RLS.

**Trigger** para crear automaticamente un perfil al registrar usuario via `auth.users`.

**Politicas RLS:**
- `profiles`: lectura propia para todos, lectura/escritura completa para admins.
- `user_roles`: solo lectura para autenticados, escritura solo admins (via `has_role`).
- Tablas existentes (`disfraces`, `piezas`, `ubicaciones`, `qrcodes`, `audit_log`): se actualizan para requerir autenticacion (`auth.uid() IS NOT NULL`).

### 2. Edge Function: `admin-create-user`

Funcion backend que usa la service role key para:
- Crear usuario en `auth.users` con email sintetico `{dni}@disfracesjulissa.app`
- Insertar perfil en `profiles`
- Asignar rol en `user_roles`

Solo ejecutable por administradores (se valida el JWT y el rol).

### 3. Componentes frontend

**`src/pages/Login.tsx`** - Pagina de inicio de sesion:
- Campo DNI (solo numeros, validacion de longitud)
- Campo contrasena
- Boton "Iniciar Sesion"
- Mensajes de error claros
- Diseno consistente con la estetica del sistema

**`src/hooks/useAuth.ts`** - Hook de autenticacion:
- Estado de sesion reactivo via `onAuthStateChange`
- Funciones `signIn(dni, password)`, `signOut()`
- Consulta del perfil y rol del usuario
- Conversion DNI a email sintetico internamente

**`src/components/auth/ProtectedRoute.tsx`** - Wrapper de rutas:
- Redirige a `/login` si no hay sesion
- Opcionalmente requiere rol admin

**`src/pages/Usuarios.tsx`** - Panel de gestion de usuarios (solo admin):
- Lista de usuarios con DNI, nombre, rol, estado
- Boton para crear nuevo usuario (dialog con DNI, nombre, contrasena, rol)
- Editar nombre, rol, activar/desactivar
- No se permite eliminar, solo desactivar (baja logica)

**`src/components/layout/AppSidebar.tsx`** - Actualizacion:
- Mostrar enlace "Usuarios" solo si el usuario es admin
- Boton de cerrar sesion en la parte inferior

### 4. Actualizacion de rutas (App.tsx)

- `/login` - Pagina publica
- `/` - Inventario (protegida)
- `/ubicaciones` - Ubicaciones (protegida)
- `/usuarios` - Gestion de usuarios (protegida, solo admin)

### 5. Configuracion de auth

- Deshabilitar auto-confirmacion de email (los usuarios son creados por el admin, se confirman automaticamente via la edge function con service role)
- Deshabilitar registro publico (solo el admin crea cuentas)

### 6. Seed del primer administrador

Se creara el primer usuario administrador via la edge function o directamente en la migracion, para que pueda gestionar el resto de cuentas. Se le pedira al usuario que proporcione un DNI y contrasena para el admin inicial.

## Buenas practicas de seguridad incluidas

- Roles en tabla separada (nunca en profiles)
- Funcion `has_role` con SECURITY DEFINER para evitar recursion RLS
- Validacion server-side en edge function (JWT + rol)
- Contrasenas nunca expuestas en frontend
- Baja logica en lugar de eliminacion
- Auditoria existente se mantiene
- Sin credenciales hardcodeadas
- `search_path` explicitamente configurado en funciones

