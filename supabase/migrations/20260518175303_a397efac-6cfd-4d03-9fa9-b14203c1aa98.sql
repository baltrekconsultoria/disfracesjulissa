-- Permitir múltiples unidades físicas con mismo Nombre+Categoría+Talla.
-- Cada unidad mantiene su propio UUID, SKU y QR (trazabilidad por unidad).
DROP INDEX IF EXISTS public.idx_disfraces_unique_active;