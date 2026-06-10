-- Borra fotos de Drive de todos los disfraces que hoy comparten algún archivo
-- de Drive con otro disfraz de nombre distinto (síntoma del bug del normalizador).
WITH cruzados AS (
  SELECT f.drive_file_id
  FROM public.disfraz_fotos f
  JOIN public.disfraces d ON d.id = f.disfraz_id
  WHERE f.origen = 'drive' AND f.drive_file_id IS NOT NULL
  GROUP BY f.drive_file_id
  HAVING count(DISTINCT d.nombre) > 1
),
afectados AS (
  SELECT DISTINCT f.disfraz_id
  FROM public.disfraz_fotos f
  JOIN cruzados c ON c.drive_file_id = f.drive_file_id
)
DELETE FROM public.disfraz_fotos
WHERE origen = 'drive'
  AND disfraz_id IN (SELECT disfraz_id FROM afectados);

-- Limpia la columna legacy imagen_url para los disfraces que quedaron sin foto.
UPDATE public.disfraces d
SET imagen_url = NULL, updated_at = now()
WHERE NOT EXISTS (
  SELECT 1 FROM public.disfraz_fotos f WHERE f.disfraz_id = d.id
)
AND d.imagen_url IS NOT NULL;