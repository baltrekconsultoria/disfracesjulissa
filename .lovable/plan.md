
# Reparar SKU perdido y proteger contra futuras perdidas

## Problema
El disfraz "hulk" ya tiene el SKU vacio en la base de datos porque fue editado antes de aplicar la correccion de codigo. El fix de codigo ya esta en su lugar, pero necesitamos:

1. Regenerar el SKU para los registros que ya lo perdieron
2. Agregar proteccion a nivel de base de datos para que nunca se pueda borrar un SKU existente via UPDATE

## Cambios

### 1. Migracion SQL
- Ejecutar un UPDATE para regenerar el SKU del registro "hulk" (y cualquier otro con SKU vacio) usando la misma secuencia `disfraces_sku_seq` y formato `DJ-XXXXXX`
- Crear un trigger `fn_protect_sku` que impida que un UPDATE cambie el SKU a vacio o NULL si ya tenia un valor. Esto es una proteccion a nivel de base de datos, independiente del codigo frontend

```sql
-- Reasignar SKU a registros que lo perdieron
UPDATE disfraces
SET sku = 'DJ-' || LPAD(nextval('disfraces_sku_seq')::text, 6, '0')
WHERE sku IS NULL OR sku = '';

-- Trigger para proteger el SKU en updates futuros
CREATE OR REPLACE FUNCTION fn_protect_sku()
RETURNS trigger AS $$
BEGIN
  IF OLD.sku IS NOT NULL AND OLD.sku <> ''
     AND (NEW.sku IS NULL OR NEW.sku = '') THEN
    NEW.sku := OLD.sku;
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER trg_protect_sku
BEFORE UPDATE ON disfraces
FOR EACH ROW
EXECUTE FUNCTION fn_protect_sku();
```

### 2. Sin cambios de codigo
El fix en `DisfrazForm.tsx` (excluir `sku` del payload en edicion) ya esta aplicado. El trigger es una capa adicional de seguridad.

## Resultado esperado
- El disfraz "hulk" recupera su numero de SKU (ej: `DJ-000003`)
- Ningun UPDATE futuro podra borrar el SKU de un disfraz existente
