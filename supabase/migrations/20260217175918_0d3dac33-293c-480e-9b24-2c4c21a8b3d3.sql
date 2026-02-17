
-- Enum for computed status
CREATE TYPE public.disfraz_estado_general AS ENUM ('disponible', 'incompleto', 'no_disponible', 'baja');

-- Add column (non-nullable with default)
ALTER TABLE public.disfraces
  ADD COLUMN estado_general disfraz_estado_general NOT NULL DEFAULT 'disponible';

-- Index for filtering by estado_general
CREATE INDEX idx_disfraces_estado_general ON public.disfraces(estado_general);
CREATE INDEX idx_disfraces_activo_estado ON public.disfraces(activo, estado_general);

-- Core function: recalculates estado_general for a given disfraz
CREATE OR REPLACE FUNCTION public.compute_estado_general(p_disfraz_id UUID)
RETURNS disfraz_estado_general
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT
    CASE
      WHEN NOT (SELECT activo FROM disfraces WHERE id = p_disfraz_id) THEN 'baja'::disfraz_estado_general
      WHEN EXISTS (SELECT 1 FROM piezas WHERE disfraz_id = p_disfraz_id AND estado_pieza IN ('dañado', 'perdido')) THEN 'incompleto'::disfraz_estado_general
      WHEN EXISTS (SELECT 1 FROM piezas WHERE disfraz_id = p_disfraz_id AND estado_pieza = 'en_reparacion') THEN 'no_disponible'::disfraz_estado_general
      ELSE 'disponible'::disfraz_estado_general
    END
$$;

-- Trigger on disfraces: when activo changes, recompute
CREATE OR REPLACE FUNCTION public.trg_recompute_estado_disfraces()
RETURNS TRIGGER AS $$
BEGIN
  NEW.estado_general := public.compute_estado_general(NEW.id);
  RETURN NEW;
END;
$$ LANGUAGE plpgsql SET search_path = public;

CREATE TRIGGER trg_estado_general_disfraces
  BEFORE INSERT OR UPDATE ON public.disfraces
  FOR EACH ROW EXECUTE FUNCTION public.trg_recompute_estado_disfraces();

-- Trigger on piezas: when pieza changes, update parent disfraz
CREATE OR REPLACE FUNCTION public.trg_recompute_estado_piezas()
RETURNS TRIGGER AS $$
DECLARE
  v_disfraz_id UUID;
  v_new_estado disfraz_estado_general;
BEGIN
  -- Get the relevant disfraz_id
  IF TG_OP = 'DELETE' THEN
    v_disfraz_id := OLD.disfraz_id;
  ELSE
    v_disfraz_id := NEW.disfraz_id;
  END IF;

  -- Compute new estado
  v_new_estado := public.compute_estado_general(v_disfraz_id);

  -- Update disfraz (this will NOT re-trigger trg_estado_general_disfraces
  -- because we update estado_general directly and the BEFORE trigger
  -- will just confirm the same value)
  UPDATE public.disfraces SET estado_general = v_new_estado WHERE id = v_disfraz_id;

  IF TG_OP = 'DELETE' THEN
    RETURN OLD;
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql SET search_path = public;

CREATE TRIGGER trg_estado_general_piezas
  AFTER INSERT OR UPDATE OR DELETE ON public.piezas
  FOR EACH ROW EXECUTE FUNCTION public.trg_recompute_estado_piezas();
