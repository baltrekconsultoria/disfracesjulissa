
-- Drop triggers (correct names)
DROP TRIGGER IF EXISTS trg_estado_general_disfraces ON public.disfraces;
DROP TRIGGER IF EXISTS trg_recompute_estado_disfraces ON public.disfraces;
DROP TRIGGER IF EXISTS trg_recompute_estado_piezas ON public.piezas;
DROP TRIGGER IF EXISTS trg_estado_general_piezas ON public.piezas;

-- Drop functions with CASCADE
DROP FUNCTION IF EXISTS public.trg_recompute_estado_disfraces() CASCADE;
DROP FUNCTION IF EXISTS public.trg_recompute_estado_piezas() CASCADE;
DROP FUNCTION IF EXISTS public.compute_estado_general(uuid) CASCADE;

-- Drop column
ALTER TABLE public.disfraces DROP COLUMN IF EXISTS estado_general;

-- Drop enum
DROP TYPE IF EXISTS public.disfraz_estado_general;
