
-- Sequence for SKU generation (concurrency-safe, no gaps concern)
CREATE SEQUENCE IF NOT EXISTS public.disfraces_sku_seq START WITH 1 INCREMENT BY 1;

-- Initialize sequence to max existing SKU number if any exist
DO $$
DECLARE
  max_num INT;
BEGIN
  SELECT COALESCE(MAX(NULLIF(regexp_replace(sku, '[^0-9]', '', 'g'), '')::INT), 0)
  INTO max_num FROM public.disfraces;
  IF max_num > 0 THEN
    PERFORM setval('public.disfraces_sku_seq', max_num);
  END IF;
END $$;

-- Function to auto-generate SKU
CREATE OR REPLACE FUNCTION public.fn_auto_sku()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $function$
BEGIN
  IF NEW.sku IS NULL OR TRIM(NEW.sku) = '' THEN
    NEW.sku := 'DJ-' || LPAD(nextval('public.disfraces_sku_seq')::TEXT, 6, '0');
  END IF;
  RETURN NEW;
END;
$function$;

-- Trigger BEFORE INSERT (runs before audit trigger)
CREATE TRIGGER trg_auto_sku
  BEFORE INSERT ON public.disfraces
  FOR EACH ROW
  EXECUTE FUNCTION public.fn_auto_sku();
