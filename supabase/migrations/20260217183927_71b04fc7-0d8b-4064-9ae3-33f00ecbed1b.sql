SELECT setval('public.disfraces_sku_seq',
  COALESCE(
    (SELECT MAX(CAST(SUBSTRING(sku FROM 4) AS INTEGER))
     FROM public.disfraces
     WHERE sku ~ '^DJ-[0-9]+$'),
    0
  )
);