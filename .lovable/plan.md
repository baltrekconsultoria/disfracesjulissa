

## Plan: Botón Guardar en todas las fases + Navegación libre entre pasos

### Cambios en `src/components/inventory/DisfrazForm.tsx`

#### 1. Navegación libre entre pasos (step indicator clickeable)
- Línea 251: Cambiar `if (i < step) setStep(i)` → `setStep(i)` (permitir click en cualquier paso, no solo los anteriores)
- Línea 254: Actualizar estilos para que los pasos futuros también tengan cursor pointer: `i > step ? "bg-muted text-muted-foreground cursor-pointer hover:bg-muted/80"` 

#### 2. Botón Guardar visible en las 4 fases (solo en modo edición)
- Mover el botón "Guardar" (actualmente solo en step 0, líneas 421-453) fuera del condicional `step === 0`
- Mostrar el botón en todas las fases cuando `isEditing` es true
- El botón ejecutará `handleSubmit` (guardado completo incluyendo piezas, ubicación, etc.) en lugar de solo guardar campos básicos

#### Archivos a modificar
- `src/components/inventory/DisfrazForm.tsx`

