
# Agregar trazabilidad de usuario en inventario

## Objetivo
Mostrar quien registro, modifico y dio de baja cada disfraz, tanto en la tabla del inventario como en el detalle.

## Diagnostico actual
- La tabla `audit_log` tiene columna `user_id` pero siempre esta en NULL porque los triggers no capturan `auth.uid()`.
- La tabla `disfraces` no tiene columna `created_by` para saber quien registro el disfraz.

## Cambios propuestos

### 1. Migracion SQL

**Agregar columna `created_by` a disfraces:**
```sql
ALTER TABLE disfraces ADD COLUMN created_by uuid REFERENCES auth.users(id);
```

**Corregir triggers de auditoria para capturar el usuario:**
Actualizar `fn_audit_trigger` y `fn_audit_piezas_trigger` para que registren `auth.uid()` en la columna `user_id`.

**Actualizar registros existentes:** Asignar el usuario admin actual a los disfraces existentes que no tienen `created_by`.

### 2. Hook `useDisfraces.ts`
- Agregar `created_by` al tipo `Disfraz`
- Modificar la query principal para hacer join con `profiles` via `created_by` y traer el nombre del usuario que registro:
  ```
  select *, ubicaciones(path, nombre), created_by_profile:profiles!created_by(nombre_completo)
  ```

### 3. `DisfrazForm.tsx`
- Incluir `created_by: auth.uid()` en el payload al crear un disfraz nuevo (no al editar)

### 4. `InventoryList.tsx`
- Agregar columna "Registrado por" en la tabla con el nombre del usuario
- Agregar skeleton y celda correspondiente

### 5. `DisfrazDetail.tsx`
- En la seccion "Fechas y registro", mostrar quien registro el disfraz
- Agregar seccion "Ultimo cambio" consultando el audit_log para mostrar quien hizo la ultima modificacion y quien dio de baja

### 6. Hook auxiliar `useAuditInfo`
Crear un pequeno hook que consulte el audit_log para un disfraz especifico y devuelva:
- Usuario que dio de alta (de `created_by` en disfraces)
- Usuario que dio de baja (ultimo SOFT_DELETE en audit_log)
- Ultimo usuario que modifico (ultimo UPDATE en audit_log)
Hacer join con `profiles` para mostrar nombres.

---

## Detalle tecnico

### Archivos a modificar
1. **Migracion SQL** - columna `created_by`, fix triggers auditoria
2. `src/hooks/useDisfraces.ts` - tipo Disfraz, query con join profiles
3. `src/hooks/useAuditInfo.ts` - nuevo hook para consultar audit_log
4. `src/components/inventory/DisfrazForm.tsx` - enviar created_by en creacion
5. `src/components/inventory/InventoryList.tsx` - columna "Registrado por"
6. `src/components/inventory/DisfrazDetail.tsx` - mostrar usuario en fechas y baja

### Resultado esperado
- En la tabla de inventario aparece una columna con el nombre de quien registro cada disfraz
- En el detalle se ve quien registro, quien modifico por ultima vez, y quien dio de baja
- El audit_log empieza a capturar el user_id en cada accion futura
