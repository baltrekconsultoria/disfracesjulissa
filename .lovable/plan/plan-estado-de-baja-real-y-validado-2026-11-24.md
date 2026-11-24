# Plan: estado «De Baja» real y validado

## Causa
Al dar de baja, el disfraz solo se marcaba como inactivo y conservaba su estado anterior. Por eso en la lista sale «Disponible» atenuado. Tampoco se revisaba si tenía contrato o algún proceso abierto.

## Qué se hará

**1. Corregir los disfraces que ya están dados de baja (40 de 41)**
- Los 40 que no tienen contrato ni proceso abierto pasan a estado «De Baja». Se guarda el estado que tenían antes.
- **DJ-000188 no se toca**, como elegiste. Sigue con el contrato N° 000030 abierto y aparece en la lista con el aviso «Revisar: contrato N° 000030 abierto».

**2. Validar antes de dar de baja (de ahora en adelante)**
No se podrá dar de baja un disfraz que tenga:
- un contrato reservado, alquilado, vencido u observado;
- una orden abierta en Lavandería o Taller;
- un traslado o una transferencia en curso.

Si tiene alguno, se muestra el motivo exacto (por ejemplo «Tiene el contrato N° 000123 vigente») y no cambia nada. Si pasa la validación, queda inactivo y con estado «De Baja».

**3. Reactivar**
Al reactivar, el disfraz vuelve al estado que tenía antes de la baja. Si no hay registro de ese estado, vuelve como «Observado», para que pase por inspección antes de alquilarse.

**4. Pantalla**
- En la lista y en el detalle, los disfraces dados de baja muestran el badge «De Baja», no el estado anterior.
- No se puede cambiar el estado de un disfraz dado de baja desde el badge; primero hay que reactivarlo.

## Pruebas
- No se puede dar de baja un disfraz con contrato vigente ni con una orden de lavandería abierta.
- Un disfraz libre pasa a «De Baja» y, al reactivarlo, recupera su estado anterior.

## Detalles técnicos
- Migración: columna `disfraces.estado_antes_baja` (nullable). RPC `dar_de_baja_disfraz(_id, _motivo)` y `reactivar_disfraz(_id)` (SECURITY DEFINER, verifica `is_active_staff` y permiso de inventario, valida alquileres/ordenes_lavanderia/ordenes_taller/traslados/transferencia_items abiertos). Trigger de guarda: si `activo` pasa a false por otra vía, aplica la misma validación.
- Corrección de datos (UPDATE auditado vía audit_log trigger existente): `estado_alquiler='de_baja'`, `estado_antes_baja=estado actual` para inactivos sin contrato/proceso abierto, excluyendo DJ-000188.
- `useSoftDeleteDisfraz` / `useReactivateDisfraz` pasan a usar las RPC; `InventoryList` muestra badge «De Baja» y aviso de revisión, y deshabilita el editor de estado si está inactivo.
