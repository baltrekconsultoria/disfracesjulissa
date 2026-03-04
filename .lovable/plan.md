

## Plan: Agregar filtro "Alquilado" en Recepción + 5 datos de prueba

### 1. Filtro "Alquilado" en el historial

En `src/pages/Recepcion.tsx`:
- Agregar una opción "Alquilado" al Select de filtro del historial, con valor `"activo"`. Este valor ya existe en el enum `alquiler_estado` y representa los disfraces que están fuera de tienda (alquilados actualmente).
- Cambiar el default del filtro de `"devuelto"` a `"activo"` para que al entrar se vean primero los alquilados.
- Asegurar que la opción "Alquilado" aparezca como primera opción en el dropdown, separada visualmente de las demás.

Alternativamente, se puede agregar como una opción adicional con label "Alquilado (fuera de tienda)" que filtre por estado `activo`.

En `src/hooks/useAlquileres.ts`:
- No requiere cambios, ya soporta filtrar por estado `activo`.

### 2. Datos de prueba

Insertar 5 alquileres con estado `activo` en la base de datos vía migración SQL, usando disfraces y clientes existentes. Si no hay suficientes, crear clientes de prueba también.

Se necesita verificar qué disfraces y clientes existen antes de crear los datos.

### Archivos afectados
- `src/pages/Recepcion.tsx` — agregar opción "Alquilado" al Select del historial
- `supabase/migrations/` — nueva migración con 5 registros de prueba

