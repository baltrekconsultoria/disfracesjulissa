
# Problema

En **Traslados → Pendientes** no aparece DJ-000602 aunque el registro existe correctamente en BD (estado `pendiente`, Breña → Lince, contrato 000169). Las 4 pestañas muestran "Sin traslados en esta categoría".

# Causa raíz

La consulta de `useTraslados` (en `src/hooks/useTraslados.ts`) hace un embed PostgREST:

```ts
.select("*, ..., alquileres(numero_contrato, fecha_recoge, clientes(nombre))")
```

Pero hay **dos FKs** entre `traslados` y `alquileres`:

- `traslados_alquiler_id_fkey`: `traslados.alquiler_id → alquileres.id` ← la que queremos
- `fk_alquileres_traslado`: `alquileres.traslado_id → traslados.id` ← añadida después

PostgREST devuelve:

```
PGRST201 — Could not embed because more than one relationship was found
for 'traslados' and 'alquileres'
```

La consulta **falla por completo**, React Query devuelve `[]` y la UI muestra vacío en todas las pestañas. Esto afecta a TODOS los traslados, no solo a DJ-000602.

# Solución

Desambiguar el embed indicando explícitamente la FK a usar, según sugiere el propio error de PostgREST.

## Cambio (1 archivo, 1 línea)

En `src/hooks/useTraslados.ts`, dentro de `useTraslados(...)`, reemplazar:

```ts
alquileres(numero_contrato, fecha_recoge, clientes(nombre))
```

por:

```ts
alquileres!traslados_alquiler_id_fkey(numero_contrato, fecha_recoge, clientes(nombre))
```

El resto del select (`disfraces(...)`, `almacen_origen:almacen_origen_id(...)`, etc.) ya está desambiguado correctamente con alias y no necesita cambios.

## Fuera de alcance

- No se tocan triggers, RLS, ni la lógica de creación de traslados desde el wizard de alquileres.
- No se cambia la UI de `Traslados.tsx`.
- No se borran FKs existentes.

# Verificación esperada

- Traslados → Pendientes muestra la tarjeta de DJ-000602 (Breña → Lince, contrato 000169, fecha límite hoy, borde rojo por vencido).
- El badge "Pendientes" del sidebar refleja el conteo real (1).
- Cualquier traslado futuro creado desde el wizard de alquileres aparece automáticamente.
