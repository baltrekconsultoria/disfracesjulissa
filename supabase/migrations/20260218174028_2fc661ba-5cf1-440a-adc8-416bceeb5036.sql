CREATE UNIQUE INDEX idx_disfraces_unique_active
ON public.disfraces (UPPER(nombre), categoria, COALESCE(talla, ''))
WHERE activo = true;