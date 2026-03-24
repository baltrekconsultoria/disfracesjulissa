

## Plan: Actualizar usuario de pruebas a Administrador Roberto Archimbaud

### Problema
El usuario existente (DNI 98765432, "USUARIO DE PRUEBAS") necesita ser actualizado con los datos reales del administrador: Roberto Archimbaud, DNI 46753956, Cel 975903258, con perfil Administración y rol admin.

### Cambios necesarios

**1. Actualizar datos via edge function `admin-update-user`**

Dado que el DNI cambia de 98765432 a 46753956, también necesitamos actualizar el email en auth (de `98765432@disfracesjulissa.app` a `46753956@disfracesjulissa.app`). Esto requiere modificar la edge function para soportar cambio de email/DNI, y luego invocarla.

**2. Modificar `admin-update-user` edge function**
- Agregar soporte para actualizar el campo `dni` en profiles
- Agregar soporte para actualizar el email en auth via `adminClient.auth.admin.updateUserById(user_id, { email })`
- Cuando se reciba un nuevo `dni`, generar el email ficticio y actualizar ambos

**3. Ejecutar la actualización con estos datos:**
- user_id: `7a154cf0-3f80-40f1-b818-c20067a4a10d`
- nombres: `ROBERTO`
- apellidos: `ARCHIMBAUD`
- dni: `46753956` (nuevo)
- celular: `975903258`
- role_id: `4a25e646-9a46-452a-9dc9-78d5afe4cc2a` (Administración)
- role: `admin` (en user_roles)

### Archivos a modificar
- `supabase/functions/admin-update-user/index.ts` -- agregar soporte para cambio de DNI/email

### Secuencia de ejecucion
1. Modificar edge function para soportar cambio de DNI
2. Desplegar la edge function
3. Invocar la edge function con los datos del administrador para aplicar los cambios

### Nota importante
Despues de este cambio, el login sera con DNI `46753956` en lugar de `98765432`.

