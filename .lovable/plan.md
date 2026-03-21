

## Plan: Ampliar lista de tipos de trabajo

### Problema
La lista desplegable "Tipo de trabajo (taller)" en Lavandería y Taller solo tiene 5 opciones. El usuario necesita 15 opciones específicas.

### Cambios

**1. Migración SQL — reemplazar enum `orden_taller_tipo_trabajo`**

Agregar los nuevos valores al enum existente:
- `ajuste_talla`, `corte`, `reforzado`, `cambio_cierre`, `cambio_botones`, `reparacion`, `reemplazo_piezas`, `reparacion_espuma`, `pegado`, `cambio_relleno`, `aplicacion_accesorios`, `decoracion`

Nota: `costura` y `reemplazo` ya existen. `limpieza_profunda` se mantiene por compatibilidad con datos existentes. `otro` se renombra conceptualmente a "Otros" (mismo valor `otro`). `parche` ya existe.

**2. `src/hooks/useTaller.ts`**
- Ampliar el tipo `OrdenTallerTipoTrabajo` con los nuevos valores
- Actualizar `TALLER_TIPOS_TRABAJO` con las 15 opciones completas

**3. `src/hooks/useLavanderia.ts`**
- Actualizar el tipo `OrdenTallerTipoTrabajo` importado/local con los nuevos valores

**4. `src/pages/Lavanderia.tsx`**
- Reemplazar `TIPO_TRABAJO_OPTIONS` con las 15 opciones: Costura, Ajuste de talla, Corte, Reforzado, Parche, Cambio de cierre, Cambio de botones, Reparación, Reemplazo de piezas, Reparación de espuma, Pegado, Cambio de relleno, Aplicación de accesorios, Decoración, Otros

**5. `src/pages/Taller.tsx`**
- Ya usa `TALLER_TIPOS_TRABAJO` de useTaller.ts, se actualiza automáticamente

### Archivos a modificar
- 1 migración SQL (alter enum, 12 nuevos valores)
- `src/hooks/useTaller.ts`
- `src/hooks/useLavanderia.ts`
- `src/pages/Lavanderia.tsx`

