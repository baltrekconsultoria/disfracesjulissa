-- 1) Add new columns
ALTER TABLE public.disfraces
  ADD COLUMN IF NOT EXISTS categoria_vestuario text,
  ADD COLUMN IF NOT EXISTS subcategorias text[] NOT NULL DEFAULT '{}';

-- 2) GIN index for fast multi-value filtering (overlaps / contains)
CREATE INDEX IF NOT EXISTS idx_disfraces_subcategorias
  ON public.disfraces USING GIN (subcategorias);

-- 3) Backfill: copy existing single subcategoria into the new array column
UPDATE public.disfraces
SET subcategorias = ARRAY[subcategoria]
WHERE subcategoria IS NOT NULL
  AND TRIM(subcategoria) <> ''
  AND (subcategorias IS NULL OR array_length(subcategorias, 1) IS NULL);