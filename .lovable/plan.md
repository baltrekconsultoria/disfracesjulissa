# Contratos fantasma "CLIENTE MOSTRADOR" — corregir el origen

## Qué está pasando (verificado en la base de datos)

El contrato **N° 000374 (DJ-000610, Marciano Rick)** no lo creó nadie desde Alquileres.
Se creó solo, a las 17:42:38, en el mismo instante en que el disfraz pasó de `disponible` a `alquilado`.

Existe un automatismo en la base de datos (`sync_disfraz_alquiler`) que dice:
"si un disfraz pasa a estado ALQUILADO y no tiene contrato activo, crea un contrato con CLIENTE MOSTRADOR".
Fue pensado como red de seguridad, pero hoy genera contratos falsos: hay **más de 30** registros así,
todos sin cliente real, sin monto, sin firma, consumiendo numeración de contratos (000342 … 000377).

Después, en Recepción, la devolución se registró contra ese contrato fantasma y pasó a `observado` + Lavandería.
Por eso el operador ve "un alquiler generado" cuando lo que hizo fue una recepción.

Nota: en Movimientos no hay registro del cambio a ALQUILADO, es decir se hizo editando el estado del disfraz
(desde Inventario / ficha del disfraz), no desde el módulo de Alquileres.

## Qué se va a hacer

### 1. Eliminar la creación automática de contratos
Quitar del automatismo de base de datos la parte que crea contratos "CLIENTE MOSTRADOR".
Se conserva el resto de la sincronización (cerrar/actualizar el contrato real cuando el disfraz vuelve a estar disponible).
Un contrato solo podrá nacer desde el módulo de Alquileres, con cliente real.

Lo mismo en el formulario del disfraz: al marcar manualmente ALQUILADO ya no se creará ningún contrato;
en su lugar aparece un aviso "Para alquilar este disfraz use el módulo Alquileres".

### 2. Recepción sin contrato (el caso real del operador)
Hoy Recepción exige un contrato activo, y por eso se termina forzando el estado ALQUILADO.
Se agrega un botón **"Registrar ingreso sin contrato"** en la tarjeta del disfraz escaneado cuando no tiene alquiler activo:
inspección de piezas, prioridad y comentarios igual que siempre, y el disfraz sale a Lavandería/Taller
registrando el movimiento correspondiente — sin crear ningún contrato.

### 3. Limpieza de los contratos fantasma existentes
Los contratos con CLIENTE MOSTRADOR, sin firma, sin total y sin fechas se marcan como **anulados**
(no se borran: quedan trazables y desaparecen de las listas y métricas operativas).
Los disfraces asociados no cambian de estado. El contador de numeración no se reinicia.

### 4. Evitar el disfraz duplicado en Lavandería
Al registrar el ingreso se valida que no exista ya una orden de lavandería abierta para ese disfraz;
si existe, se reutiliza en lugar de crear una segunda.

## Detalle técnico

- Migración: `CREATE OR REPLACE FUNCTION public.sync_disfraz_alquiler()` sin el bloque `INSERT INTO alquileres`.
- Migración de datos: `UPDATE alquileres SET estado='anulado'` filtrando cliente MOSTRADOR + `contrato_generado_at IS NULL` + `total IS NULL`; se agrega `anulado` a la lista de estados si aún no existe.
- `src/components/inventory/DisfrazForm.tsx`: quitar el auto-create de alquiler (líneas ~281-300 y ~349-360).
- `src/pages/Recepcion.tsx`: nuevo flujo `ingresoSinContrato` reutilizando `PiezasChecklist` y el selector de prioridad.
- `src/hooks/useLavanderia.ts`: guard de orden abierta existente por `disfraz_id`.
