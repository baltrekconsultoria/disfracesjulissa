

# Pruebas funcionales y correcciones para produccion

## Problemas encontrados simulando uso intensivo

### BUG 1 - CRITICO: SKU se borra al editar un disfraz
**Archivo:** `src/components/inventory/DisfrazForm.tsx` linea 135
**Problema:** El payload de update incluye `sku: ""`, lo que sobreescribe el SKU auto-generado con cadena vacia. El trigger `fn_auto_sku` solo actua en INSERT, no en UPDATE.
**Solucion:** Excluir `sku` del payload cuando `isEditing` es true.

### BUG 2 - CRITICO: No hay prevencion de duplicados
**Problema:** Se puede registrar el mismo disfraz multiples veces sin ninguna restriccion.
**Solucion:** Crear un indice unico parcial en la base de datos: `UPPER(nombre), categoria, COALESCE(talla, '')` donde `activo = true`. Mejorar el mensaje de error en el mutation para mostrar "Ya existe un disfraz activo con ese nombre, categoria y talla".

### BUG 3 - ESTANDAR: Texto no se convierte a mayusculas
**Archivos:** `DisfrazForm.tsx`, `PiezasBuilder.tsx`, `PiezasList.tsx`, `Usuarios.tsx`, `BajaDialog.tsx`
**Problema:** Los campos de texto permiten cualquier formato. El cliente pide que todo se estandarice a mayusculas.
**Solucion:** Agregar `.toUpperCase()` en los `onChange` de todos los inputs de texto libre:
- DisfrazForm: nombre, subcategoria, talla, temporada
- PiezasBuilder: nombre_pieza, observaciones
- PiezasList: newName (agregar pieza desde detalle), editObs
- Usuarios: formNombre
- BajaDialog: reason

### BUG 4 - MEDIO: El sidebar usa `<a href>` en vez de navegacion SPA
**Archivo:** `src/components/layout/AppSidebar.tsx` lineas 54-70
**Problema:** Los links del sidebar usan `<a href={item.href}>` que causa recarga completa de la pagina en vez de navegacion SPA con React Router. Esto pierde estado, causa parpadeo y re-autenticacion innecesaria.
**Solucion:** Reemplazar `<a>` con `onClick={() => navigate(item.href)}` o usar el componente `NavLink` de React Router.

### BUG 5 - MEDIO: Login no previene navegacion con sesion activa correctamente
**Archivo:** `src/pages/Login.tsx` lineas 23-26
**Problema:** Usa `navigate()` dentro del render sin useEffect, lo cual viola las reglas de React (side effect en render). Puede causar warnings o comportamiento inesperado.
**Solucion:** Envolver la redireccion en un `useEffect` o retornar un `<Navigate>` de React Router.

### BUG 6 - BAJO: Formulario de usuario no valida campos vacios
**Archivo:** `src/pages/Usuarios.tsx` linea 88
**Problema:** Se puede crear un usuario sin DNI, sin nombre o sin contrasena. No hay validacion frontend antes de enviar al edge function.
**Solucion:** Validar que DNI tenga 7-8 digitos, nombre no este vacio, y contrasena tenga minimo 6 caracteres antes de enviar.

### BUG 7 - BAJO: Piezas agregadas desde PiezasList no se convierten a mayusculas
**Archivo:** `src/components/inventory/PiezasList.tsx` linea 147
**Problema:** Al agregar piezas desde la vista de detalle, el nombre no se convierte a mayusculas.
**Solucion:** Aplicar `.toUpperCase()` en el onChange del input.

### BUG 8 - BAJO: QueryClient sin configuracion de retry/staleTime
**Archivo:** `src/App.tsx` linea 13
**Problema:** El QueryClient usa defaults que hacen 3 retries automaticos en error y refetch agresivo. Para un sistema de inventario esto puede causar requests innecesarios.
**Solucion:** Configurar `staleTime: 30000` y `retry: 1` para reducir carga.

---

## Detalle tecnico de cambios

### 1. `src/components/inventory/DisfrazForm.tsx`
- **Linea 134-146:** Separar payload de creacion y edicion. En edicion, no incluir `sku`.
- **Linea 241:** `set("nombre", e.target.value.toUpperCase())`
- **Linea 254:** `set("subcategoria", e.target.value.toUpperCase())`
- **Linea 267:** `set("talla", e.target.value.toUpperCase())`
- **Linea 271:** `set("temporada", e.target.value.toUpperCase())`

### 2. `src/components/inventory/alta/PiezasBuilder.tsx`
- **Linea 79:** `update(i, "nombre_pieza", e.target.value.toUpperCase())`
- **Linea 98:** `update(i, "observaciones", e.target.value.toUpperCase())`

### 3. `src/components/inventory/PiezasList.tsx`
- **Linea 147:** `setNewName(e.target.value.toUpperCase())`
- **Linea 104:** `setEditObs(e.target.value.toUpperCase())`

### 4. `src/hooks/useDisfraces.ts`
- En `useCreateDisfraz` `onError`: detectar error code `23505` y mostrar mensaje amigable "Ya existe un disfraz activo con el mismo nombre, categoria y talla".

### 5. `src/components/layout/AppSidebar.tsx`
- Reemplazar `<a href>` por `<button>` con `onClick={() => navigate(item.href)}` para navegacion SPA correcta.

### 6. `src/pages/Login.tsx`
- Reemplazar el bloque `if (session) { navigate(...); return null; }` por `if (session) return <Navigate to="/" replace />;`

### 7. `src/pages/Usuarios.tsx`
- Agregar validacion en `handleSubmit`: DNI 7-8 digitos, nombre no vacio, contrasena min 6 chars (solo para crear).
- Aplicar `.toUpperCase()` al input de nombre.

### 8. `src/components/inventory/BajaDialog.tsx`
- Aplicar `.toUpperCase()` al textarea del motivo de baja.

### 9. `src/App.tsx`
- Configurar QueryClient con `defaultOptions: { queries: { staleTime: 30000, retry: 1 } }`.

### 10. Migracion SQL
```sql
CREATE UNIQUE INDEX idx_disfraces_unique_active
ON public.disfraces (UPPER(nombre), categoria, COALESCE(talla, ''))
WHERE activo = true;
```

## Resumen de archivos a modificar
1. `src/components/inventory/DisfrazForm.tsx` - Fix SKU + mayusculas
2. `src/components/inventory/alta/PiezasBuilder.tsx` - Mayusculas
3. `src/components/inventory/PiezasList.tsx` - Mayusculas
4. `src/hooks/useDisfraces.ts` - Mensaje duplicados
5. `src/components/layout/AppSidebar.tsx` - Navegacion SPA
6. `src/pages/Login.tsx` - Fix redirect
7. `src/pages/Usuarios.tsx` - Validacion + mayusculas
8. `src/components/inventory/BajaDialog.tsx` - Mayusculas
9. `src/App.tsx` - QueryClient config
10. Migracion SQL - Indice unico

