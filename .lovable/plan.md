

## Plan: Trigger de base de datos para sincronizar alquileres automaticamente

### Problema raiz

La creacion del registro en `alquileres` depende de codigo React del lado del cliente (lineas 249-262 de DisfrazForm.tsx). Si el `cliente_id` no esta seteado, si hay un error de red, o si el estado se cambia por otra ruta, el registro de alquiler **nunca se crea** y el disfraz no aparece en Recepcion. Esto es fragil y se rompe repetidamente.

### Solucion: Trigger en base de datos (a prueba de fallos)

Crear un trigger PostgreSQL en la tabla `disfraces` que, cada vez que `estado_alquiler` cambie a `'alquilado'`, verifique si ya existe un alquiler activo. Si no existe, lo crea automaticamente con un "CLIENTE MOSTRADOR" generico.

Esto garantiza que **sin importar como se cambie el estado** (formulario, edicion directa, otro modulo), el alquiler siempre existira.

### Cambios

**1. Migracion SQL — Crear trigger `sync_disfraz_alquiler`**

```sql
-- Asegurar que CLIENTE MOSTRADOR existe
INSERT INTO clientes (nombre, notas)
SELECT 'CLIENTE MOSTRADOR', 'Cliente generico para alquileres sin cliente asignado'
WHERE NOT EXISTS (SELECT 1 FROM clientes WHERE nombre = 'CLIENTE MOSTRADOR');

-- Backfill: crear alquileres faltantes para TODA la data actual
INSERT INTO alquileres (disfraz_id, cliente_id, estado, notas)
SELECT d.id, c.id, 'activo', 'Auto-creado por sincronizacion'
FROM disfraces d
CROSS JOIN clientes c
WHERE c.nombre = 'CLIENTE MOSTRADOR'
  AND d.estado_alquiler = 'alquilado'
  AND d.activo = true
  AND NOT EXISTS (
    SELECT 1 FROM alquileres a
    WHERE a.disfraz_id = d.id AND a.estado IN ('activo', 'reservado')
  );

-- Funcion trigger
CREATE OR REPLACE FUNCTION sync_disfraz_alquiler()
RETURNS trigger LANGUAGE plpgsql
SECURITY DEFINER SET search_path = 'public' AS $$
BEGIN
  IF NEW.estado_alquiler = 'alquilado'
     AND (OLD.estado_alquiler IS DISTINCT FROM 'alquilado')
     AND NOT EXISTS (
       SELECT 1 FROM alquileres
       WHERE disfraz_id = NEW.id AND estado IN ('activo','reservado')
     )
  THEN
    INSERT INTO alquileres (disfraz_id, cliente_id, estado, notas)
    SELECT NEW.id, id, 'activo', 'Auto-creado por trigger'
    FROM clientes WHERE nombre = 'CLIENTE MOSTRADOR' LIMIT 1;
  END IF;
  RETURN NEW;
END $$;

-- Trigger
DROP TRIGGER IF EXISTS trg_sync_disfraz_alquiler ON disfraces;
CREATE TRIGGER trg_sync_disfraz_alquiler
  AFTER INSERT OR UPDATE OF estado_alquiler ON disfraces
  FOR EACH ROW EXECUTE FUNCTION sync_disfraz_alquiler();
```

**2. Codigo React (sin cambios criticos)**

El codigo existente en `DisfrazForm.tsx` (lineas 249-262) seguira funcionando normalmente cuando hay cliente seleccionado. El trigger actua como **red de seguridad**: si el codigo del cliente crea el alquiler primero, el trigger detecta que ya existe y no duplica. Si el codigo falla o no tiene cliente, el trigger lo crea con CLIENTE MOSTRADOR.

### Resultado

- DJ-000295 y cualquier otro disfraz inconsistente se corrige inmediatamente con el backfill
- Cualquier cambio futuro a "alquilado" (desde cualquier parte del sistema) siempre tendra su alquiler activo
- El modulo de Recepcion mostrara todos los disfraces alquilados sin excepcion

### Archivos
| Tipo | Detalle |
|------|---------|
| Migracion SQL | Backfill + funcion + trigger |
| Codigo React | Sin cambios necesarios |

