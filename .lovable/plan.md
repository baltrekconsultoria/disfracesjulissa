## Causa raíz del fallo del contrato 000243

La tabla `alquileres` tiene un índice único sobre `numero_contrato` solo:

```
ux_alquileres_numero_contrato  UNIQUE (numero_contrato)
```

`useCreateAlquilerGrupo` inserta N filas con el mismo `numero_contrato` (una por disfraz). La primera fila pasa, las demás truenan con `duplicate key value violates unique constraint`. Por eso en BD quedó **solo 1 disfraz** del contrato 000243 y el toast dijo "X fallaron" sin explicar por qué.

Confirmado en BD: contrato 000243 tiene solo 1 fila (`DJ-...` del único disfraz que se logró insertar) aunque tu resumen mostraba más.

## Cambios

### 1. Migración DB — reemplazar el índice único
- `DROP INDEX public.ux_alquileres_numero_contrato;`
- `CREATE UNIQUE INDEX ux_alquileres_numero_contrato_disfraz ON public.alquileres (numero_contrato, disfraz_id);`

Permite filas compartiendo `numero_contrato` y previene duplicar el mismo disfraz en el mismo contrato.

### 2. Toast con causa real del error
`src/hooks/useAlquileres.ts` (líneas 397–410): cuando `failures.length > 0`, incluir `failures[0].error` en el `toast.warning` para que el usuario vea la causa.

### 3. Resumen del wizard (paso 4) muestra TODOS los disfraces
`src/components/alquileres/AlquilerWizard.tsx` (línea ~722): hoy muestra `Disfraz: SKU — NOMBRE` (un solo disfraz). Cambiar a:

- Si `items.length === 1` → conservar la línea actual (sin regresión).
- Si `items.length > 1` → reemplazar por:
  ```
  Disfraces (N):
   1. DJ-000603 — PRUEBAS PRUEBAS 01 · T L
   2. DJ-000801 — BATMAN · T M
   3. DJ-000420 — CATWOMAN · T S
  ```
  Lista compacta, con SKU + nombre + talla por cada disfraz del array de items del wizard.

### 4. Contrato 000243 — limpieza
Quedó incompleto (1 disfraz en BD vs. varios en el resumen). Opciones para el usuario:

- **A. Anular** el contrato 000243 (delete o estado=`anulado`) y volver a generarlo desde cero con el wizard (recomendado).
- **B. Dejarlo** si ese único disfraz registrado era el correcto.

No se pueden recuperar los disfraces faltantes — el resto del payload nunca se persistió.

## Fuera de alcance

- Cambios al PDF o al flujo Recepción/Lavandería/Taller/Inventario — todos ya soportan multi-disfraz por diseño; el bug era exclusivamente la restricción de BD + el resumen visual del paso 4.

## Pruebas

1. Crear un contrato nuevo con 3 disfraces → resumen del paso 4 lista los 3, se insertan las 3 filas con el mismo `numero_contrato`, toast verde.
2. Crear contrato single → resumen y flujo idénticos al actual.
3. Forzar duplicado (mismo disfraz dos veces) → toast warning con el mensaje real "duplicate key…".
4. Imprimir PDF del contrato multi recién creado → confirma que todos los disfraces aparecen (ya implementado).
