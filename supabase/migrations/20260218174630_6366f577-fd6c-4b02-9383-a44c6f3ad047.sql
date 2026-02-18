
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
