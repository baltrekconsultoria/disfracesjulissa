-- Limpieza one-shot: borrar todas las fotos importadas de Drive para los disfraces
-- JEDY 1..JEDY 8 (DJ-000789..DJ-000796). Quedaron cruzadas por el bug de
-- normalización (se borraba el número final del nombre del archivo).
-- Tras esta limpieza, se debe re-correr "Sincronizar Drive" para que cada
-- "Jedy N.png" vaya a su disfraz JEDY N correcto.
DELETE FROM public.disfraz_fotos
WHERE origen = 'drive'
  AND disfraz_id IN (
    SELECT id FROM public.disfraces
    WHERE sku IN ('DJ-000789','DJ-000790','DJ-000791','DJ-000792',
                  'DJ-000793','DJ-000794','DJ-000795','DJ-000796')
  );

-- También limpiar la columna legacy imagen_url para que la UI no muestre la foto vieja.
UPDATE public.disfraces
SET imagen_url = NULL, updated_at = now()
WHERE sku IN ('DJ-000789','DJ-000790','DJ-000791','DJ-000792',
              'DJ-000793','DJ-000794','DJ-000795','DJ-000796');