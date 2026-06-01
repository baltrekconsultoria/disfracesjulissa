
-- =========================================================
-- Fotos de disfraces (HD, multiples, manual + drive)
-- =========================================================

-- 1) Tabla disfraz_fotos
CREATE TABLE public.disfraz_fotos (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  disfraz_id uuid NOT NULL REFERENCES public.disfraces(id) ON DELETE CASCADE,
  url text NOT NULL,
  storage_path text,
  orden integer NOT NULL DEFAULT 0,
  es_principal boolean NOT NULL DEFAULT false,
  origen text NOT NULL DEFAULT 'manual' CHECK (origen IN ('manual','drive')),
  drive_file_id text UNIQUE,
  width integer,
  height integer,
  size_bytes integer,
  uploaded_by uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX idx_disfraz_fotos_disfraz_orden ON public.disfraz_fotos(disfraz_id, orden);
CREATE INDEX idx_disfraz_fotos_principal ON public.disfraz_fotos(disfraz_id) WHERE es_principal = true;

-- 2) GRANTs (lectura publica para mostrar imagenes; escritura solo authenticated con RLS)
GRANT SELECT ON public.disfraz_fotos TO anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.disfraz_fotos TO authenticated;
GRANT ALL ON public.disfraz_fotos TO service_role;

-- 3) RLS
ALTER TABLE public.disfraz_fotos ENABLE ROW LEVEL SECURITY;

CREATE POLICY "public_select_disfraz_fotos"
  ON public.disfraz_fotos FOR SELECT
  USING (true);

CREATE POLICY "staff_insert_disfraz_fotos"
  ON public.disfraz_fotos FOR INSERT
  TO authenticated
  WITH CHECK (has_role(auth.uid(),'admin'::app_role) OR has_permission(auth.uid(),'inventario','write'));

CREATE POLICY "staff_update_disfraz_fotos"
  ON public.disfraz_fotos FOR UPDATE
  TO authenticated
  USING (has_role(auth.uid(),'admin'::app_role) OR has_permission(auth.uid(),'inventario','write'));

CREATE POLICY "staff_delete_disfraz_fotos"
  ON public.disfraz_fotos FOR DELETE
  TO authenticated
  USING (has_role(auth.uid(),'admin'::app_role) OR has_permission(auth.uid(),'inventario','write'));

-- 4) Trigger updated_at
CREATE TRIGGER trg_disfraz_fotos_updated_at
  BEFORE UPDATE ON public.disfraz_fotos
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

-- 5) Trigger: solo una principal por disfraz
CREATE OR REPLACE FUNCTION public.fn_disfraz_fotos_single_principal()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  IF NEW.es_principal = true THEN
    UPDATE public.disfraz_fotos
    SET es_principal = false
    WHERE disfraz_id = NEW.disfraz_id
      AND id <> NEW.id
      AND es_principal = true;
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER trg_disfraz_fotos_single_principal
  AFTER INSERT OR UPDATE OF es_principal ON public.disfraz_fotos
  FOR EACH ROW
  WHEN (NEW.es_principal = true)
  EXECUTE FUNCTION public.fn_disfraz_fotos_single_principal();

-- 6) Sync inverso: cuando se inserta/actualiza una foto principal, refleja en disfraces.imagen_url
CREATE OR REPLACE FUNCTION public.fn_disfraz_fotos_sync_legacy()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_new_url text;
BEGIN
  IF TG_OP = 'DELETE' THEN
    SELECT url INTO v_new_url
    FROM public.disfraz_fotos
    WHERE disfraz_id = OLD.disfraz_id
    ORDER BY es_principal DESC, orden ASC, created_at ASC
    LIMIT 1;
    UPDATE public.disfraces SET imagen_url = v_new_url, updated_at = now()
    WHERE id = OLD.disfraz_id AND imagen_url IS DISTINCT FROM v_new_url;
    RETURN OLD;
  END IF;

  SELECT url INTO v_new_url
  FROM public.disfraz_fotos
  WHERE disfraz_id = NEW.disfraz_id
  ORDER BY es_principal DESC, orden ASC, created_at ASC
  LIMIT 1;
  UPDATE public.disfraces SET imagen_url = v_new_url, updated_at = now()
  WHERE id = NEW.disfraz_id AND imagen_url IS DISTINCT FROM v_new_url;
  RETURN NEW;
END;
$$;

CREATE TRIGGER trg_disfraz_fotos_sync_legacy
  AFTER INSERT OR UPDATE OR DELETE ON public.disfraz_fotos
  FOR EACH ROW EXECUTE FUNCTION public.fn_disfraz_fotos_sync_legacy();

-- 7) Backfill: migrar imagen_url existente a disfraz_fotos como principal manual
INSERT INTO public.disfraz_fotos (disfraz_id, url, orden, es_principal, origen)
SELECT id, imagen_url, 0, true, 'manual'
FROM public.disfraces
WHERE imagen_url IS NOT NULL AND imagen_url <> '';

-- =========================================================
-- Storage bucket disfraz-fotos (publico)
-- =========================================================
INSERT INTO storage.buckets (id, name, public)
VALUES ('disfraz-fotos','disfraz-fotos', true)
ON CONFLICT (id) DO UPDATE SET public = true;

-- Storage policies
CREATE POLICY "public_read_disfraz_fotos"
  ON storage.objects FOR SELECT
  USING (bucket_id = 'disfraz-fotos');

CREATE POLICY "staff_insert_disfraz_fotos_obj"
  ON storage.objects FOR INSERT
  TO authenticated
  WITH CHECK (
    bucket_id = 'disfraz-fotos'
    AND (has_role(auth.uid(),'admin'::app_role) OR has_permission(auth.uid(),'inventario','write'))
  );

CREATE POLICY "staff_update_disfraz_fotos_obj"
  ON storage.objects FOR UPDATE
  TO authenticated
  USING (
    bucket_id = 'disfraz-fotos'
    AND (has_role(auth.uid(),'admin'::app_role) OR has_permission(auth.uid(),'inventario','write'))
  );

CREATE POLICY "staff_delete_disfraz_fotos_obj"
  ON storage.objects FOR DELETE
  TO authenticated
  USING (
    bucket_id = 'disfraz-fotos'
    AND (has_role(auth.uid(),'admin'::app_role) OR has_permission(auth.uid(),'inventario','write'))
  );
