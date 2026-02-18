

# Fix: Modulo Usuarios no carga (redirige inmediatamente)

## Problema

Hay una condicion de carrera (race condition) en el hook `useAuth`. El flujo actual es:

1. `onAuthStateChange` se dispara con la sesion existente
2. Se hace `setLoading(false)` inmediatamente
3. `fetchProfileAndRole` se ejecuta despues (con `setTimeout`)
4. `ProtectedRoute` ve `loading=false`, sesion valida, pero `role` sigue siendo `null`
5. Como `isAdmin` es `false` (porque `role` es `null`), redirige a `/`

El usuario nunca llega a ver la pagina de Usuarios porque es redirigido antes de que el rol se cargue.

## Solucion

Modificar `useAuth.ts` para que `loading` no se ponga en `false` hasta que tanto la sesion como el perfil/rol esten cargados.

### Cambios en `src/hooks/useAuth.ts`

- Quitar el `setTimeout` del `fetchProfileAndRole`
- Mover `setLoading(false)` para que se ejecute **despues** de que `fetchProfileAndRole` termine
- En `onAuthStateChange`, usar `await fetchProfileAndRole()` antes de `setLoading(false)`
- En `getSession`, esperar tambien a que termine `fetchProfileAndRole` antes de poner `loading` en `false`

### Cambios en `src/components/auth/ProtectedRoute.tsx`

- Agregar una verificacion adicional: si hay sesion y `requireAdmin` pero el rol aun no se cargo (`role === null`), mostrar el spinner en lugar de redirigir

Esto evita el flash de redireccion mientras el rol se esta consultando.

## Archivos a modificar

- `src/hooks/useAuth.ts` (corregir timing de loading)
- `src/components/auth/ProtectedRoute.tsx` (agregar chequeo de rol pendiente)

