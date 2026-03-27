

## Plan: Correccion definitiva de sincronizacion Inventario-Recepcion

### Diagnostico raiz

El trigger `trg_sync_disfraz_alquiler` **no existe en la base de datos de produccion**. La seccion de triggers del sistema reporta "There are no triggers in the database". La funcion `sync_disfraz_alquiler()` existe, pero el binding del trigger no se aplico o se perdio al publicar.

Ademas, el codigo cliente en `DisfrazForm.tsx` (linea 249) tiene la condicion `&& form.cliente_id`, lo que significa que si el usuario NO selecciona un cliente (campo opcional), el alquiler nunca se crea. Y el trigger que deberia ser la red de seguridad no esta activo.

### Solucion en 3 partes

**1. Migracion SQL — Recrear trigger + backfill + indice unico**

```sql
-- Indice unico parcial: impide duplicados de alquileres activos por disfraz
CREATE UNIQUE INDEX IF NOT EXISTS ux_alquiler_activo_disfraz 
  ON alquileres(disfraz_id) WHERE estado IN ('activo','reservado');

-- Backfill data actual
INSERT INTO alquileres (disfraz_id, cliente_id, estado, notas, user_id)
SELECT d.id, c.id, 'activo', 'Backfill sync', 
  COALESCE(d.created_by, '7a154cf0-...')
FROM disfraces d
JOIN clientes c ON c.nombre = 'CLIENTE MOSTRADOR'
WHERE d.estado_alquiler = 'alquilado' AND d.activo = true
AND NOT EXISTS (
  SELECT 1 FROM alquileres a 
  WHERE a.disfraz_id = d.id AND a.estado IN ('activo','reservado')
);

-- Mejorar funcion: tambien manejar cuando se SALE de alquilado
CREATE OR REPLACE FUNCTION sync_disfraz_alquiler() ...
  -- Si cambia A alquilado: crear alquiler si no existe
  -- Si cambia DESDE alquilado a otro estado: cerrar alquiler activo

-- Recrear trigger
DROP TRIGGER IF EXISTS trg_sync_disfraz_alquiler ON disfraces;
CREATE TRIGGER trg_sync_disfraz_alquiler
  AFTER INSERT OR UPDATE OF estado_alquiler ON disfraces
  FOR EACH ROW EXECUTE FUNCTION sync_disfraz_alquiler();
```

El indice unico parcial `ux_alquiler_activo_disfraz` **impide fisicamente** que existan dos alquileres activos para el mismo disfraz, eliminando duplicados.

La funcion mejorada tambien cierra alquileres activos cuando el estado cambia DESDE "alquilado" a cualquier otro estado (devuelto, disponible, etc.).

**2. Codigo React — Eliminar dependencia de cliente_id**

En `src/components/inventory/DisfrazForm.tsx` (linea 249), la condicion `&& form.cliente_id` hace que si no hay cliente seleccionado, no se cree el alquiler. Eliminar esa condicion ya que el trigger ahora es la garantia real:

- Mantener la logica cliente-side como "mejor esfuerzo" (si hay cliente, lo usa)
- Si no hay cliente, el trigger lo crea con CLIENTE MOSTRADOR
- Agregar `ON CONFLICT DO NOTHING` al insert del cliente para evitar error por el indice unico

**3. Verificacion de publicacion**

La migracion debe publicarse a produccion para que el trigger exista alli.

### Archivos a modificar

| Tipo | Detalle |
|------|---------|
| Migracion SQL | Indice unico + backfill + funcion mejorada + trigger |
| `src/components/inventory/DisfrazForm.tsx` | Eliminar condicion `&& form.cliente_id` en linea 249, agregar manejo de conflicto |

### Resultado

- DJ-000126 y cualquier otro disfraz con estado "alquilado" aparecera inmediatamente en Recepcion
- El indice unico impide duplicados a nivel de base de datos
- El trigger funciona independientemente de la UI, es la garantia definitiva
- Cambiar desde "alquilado" a otro estado cierra automaticamente el alquiler activo

