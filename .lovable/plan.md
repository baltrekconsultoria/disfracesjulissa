

## Plan: Aplicar WriteGuard en todos los modulos y migrar usePermissions a React Query

### Problema
Los permisos de escritura no se aplican en ningun modulo. Un usuario con solo permiso de lectura puede crear, editar y cambiar estados en todos los modulos. Ademas, los cambios de permisos en el modulo de Usuarios no se reflejan inmediatamente.

### Cambios

**1. Migrar `usePermissions` a React Query** (`src/hooks/usePermissions.ts`)
- Reemplazar `useState`/`useEffect` por `useQuery` con key `['user-permissions', userId]`
- Permite invalidar el cache instantaneamente desde `useUsers` tras guardar permisos

**2. Invalidar permisos al guardar usuario** (`src/hooks/useUsers.ts`)
- En las mutations `useCreateUser` y `useUpdateUser`, agregar `queryClient.invalidateQueries({ queryKey: ['user-permissions'] })` en `onSuccess`

**3. Proteger modulo Inventario** (`src/components/inventory/InventoryList.tsx`)
- Ocultar boton "Nuevo Disfraz" sin write
- Reemplazar `InlineStatusSelect` por badge estatico sin write
- Ocultar botones Editar y Dar de baja sin write

**4. Proteger detalle de disfraz** (`src/components/inventory/DisfrazDetail.tsx`)
- Ocultar botones Editar, Dar de baja y Reactivar sin write en `inventario`

**5. Proteger modulo Lavanderia** (`src/pages/Lavanderia.tsx`)
- Ocultar boton "Enviar a Lavanderia" sin write en `lavanderia`
- Ocultar botones de accion (Iniciar Lavado, Finalizar) dentro del dialog de detalle sin write

**6. Proteger modulo Taller** (`src/pages/Taller.tsx`)
- Ocultar boton "Enviar a Taller" sin write en `taller`
- Ocultar botones de accion (Iniciar Reparacion, Completar) sin write

**7. Proteger modulo Recepcion** (`src/pages/Recepcion.tsx`)
- Ocultar formulario/boton "Registrar Ingreso" sin write en `recepcion`
- Mostrar solo el historial de alquileres en modo lectura

**8. Proteger modulo Movimientos** (`src/pages/Movimientos.tsx`)
- Ocultar boton "Exportar CSV" sin write en `movimientos` (lectura puede ver la tabla pero no exportar)

**9. Proteger modulo Ubicaciones** (`src/components/ubicaciones/UbicacionesTree.tsx`)
- Ocultar botones Agregar, Editar y Eliminar ubicaciones sin write en `ubicaciones`

**10. Proteger modulo Usuarios** (`src/pages/Usuarios.tsx`)
- Ocultar boton "Nuevo Usuario", acciones de edicion/baja/reset sin write en `usuarios`

### Patron consistente para todos los modulos

Cada modulo importara `usePermissions` y usara `hasPermission(module, 'write')` para condicionar la visibilidad de elementos de escritura. Se usara el componente `WriteGuard` para envolver botones simples, y `hasPermission` directo para logica mas compleja (como el InlineStatusSelect).

### Archivos a modificar

| Archivo | Cambio |
|---------|--------|
| `src/hooks/usePermissions.ts` | Migrar a React Query |
| `src/hooks/useUsers.ts` | Invalidar permisos en mutations |
| `src/components/inventory/InventoryList.tsx` | Proteger acciones con write |
| `src/components/inventory/DisfrazDetail.tsx` | Proteger botones con write |
| `src/pages/Lavanderia.tsx` | Proteger acciones con write |
| `src/pages/Taller.tsx` | Proteger acciones con write |
| `src/pages/Recepcion.tsx` | Proteger acciones con write |
| `src/pages/Movimientos.tsx` | Proteger exportacion con write |
| `src/components/ubicaciones/UbicacionesTree.tsx` | Proteger CRUD con write |
| `src/pages/Usuarios.tsx` | Proteger acciones con write |

