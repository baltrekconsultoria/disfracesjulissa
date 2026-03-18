-- 1. Create unified priority enum
CREATE TYPE public.orden_prioridad AS ENUM ('alta', 'media', 'baja');

-- 2. Add prioridad column to ordenes_taller
ALTER TABLE public.ordenes_taller
  ADD COLUMN prioridad public.orden_prioridad NOT NULL DEFAULT 'media';

-- 3. Migrate ordenes_lavanderia.prioridad from orden_lavanderia_prioridad to orden_prioridad
ALTER TABLE public.ordenes_lavanderia
  ALTER COLUMN prioridad DROP DEFAULT;

ALTER TABLE public.ordenes_lavanderia
  ALTER COLUMN prioridad TYPE public.orden_prioridad
  USING CASE
    WHEN prioridad::text = 'urgente' THEN 'alta'::public.orden_prioridad
    WHEN prioridad::text = 'normal' THEN 'media'::public.orden_prioridad
    ELSE 'media'::public.orden_prioridad
  END;

ALTER TABLE public.ordenes_lavanderia
  ALTER COLUMN prioridad SET DEFAULT 'media'::public.orden_prioridad;

-- 4. Drop old enum
DROP TYPE public.orden_lavanderia_prioridad;