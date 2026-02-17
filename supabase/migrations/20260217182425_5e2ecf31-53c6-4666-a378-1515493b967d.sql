
-- GIN trigram index for ILIKE search on sku + nombre + subcategoria
-- This is what the InventoryList query uses: or(sku.ilike, nombre.ilike, subcategoria.ilike)
CREATE INDEX idx_disfraces_sku_trgm ON public.disfraces USING gin (sku gin_trgm_ops);
CREATE INDEX idx_disfraces_nombre_trgm ON public.disfraces USING gin (nombre gin_trgm_ops);
CREATE INDEX idx_disfraces_subcategoria_trgm ON public.disfraces USING gin (subcategoria gin_trgm_ops);

-- Talla index for ilike filter
CREATE INDEX idx_disfraces_talla_trgm ON public.disfraces USING gin (talla gin_trgm_ops);

-- Composite covering index for the default list query: activo + created_at DESC
-- This covers the most common access pattern (solo activos, sorted by created_at)
CREATE INDEX idx_disfraces_activo_created ON public.disfraces (activo, created_at DESC);

-- Composite for activo + sku sort (second most common sort)
CREATE INDEX idx_disfraces_activo_sku ON public.disfraces (activo, sku);

-- Composite for activo + nombre sort
CREATE INDEX idx_disfraces_activo_nombre ON public.disfraces (activo, nombre);
