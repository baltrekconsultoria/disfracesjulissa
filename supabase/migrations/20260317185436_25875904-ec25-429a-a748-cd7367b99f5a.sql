
-- Create enum for rental/operational status
CREATE TYPE public.disfraz_estado_alquiler AS ENUM (
  'disponible', 'alquilado', 'reservado', 'devuelto', 'observado', 'perdido', 'vencido'
);

-- Add column to disfraces
ALTER TABLE public.disfraces
ADD COLUMN estado_alquiler public.disfraz_estado_alquiler NOT NULL DEFAULT 'disponible';

-- Index for filtering
CREATE INDEX idx_disfraces_estado_alquiler ON public.disfraces (estado_alquiler);
