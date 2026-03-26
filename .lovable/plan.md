

## Plan: Agregar boton de visibilidad de contraseña en UserForm

### Cambio

En `src/components/usuarios/UserForm.tsx`, envolver el input de contraseña en un `div relative` y agregar un boton con icono de ojo (`Eye`/`EyeOff` de lucide-react) que alterne entre `type="password"` y `type="text"`.

### Detalle tecnico

1. Agregar estado `showPassword` (boolean)
2. Cambiar el `<Input>` de contraseña para que use `type={showPassword ? "text" : "password"}`
3. Agregar un boton absoluto a la derecha del input con el icono correspondiente
4. Importar `Eye` y `EyeOff` de lucide-react

### Archivo a modificar
- `src/components/usuarios/UserForm.tsx` (lineas 174-186)

