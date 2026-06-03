
-- 1. taxonomia_keywords: keywords manuales por subcategoría
CREATE TABLE public.taxonomia_keywords (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tipo text NOT NULL,
  valor text NOT NULL,
  keyword text NOT NULL,
  peso int NOT NULL DEFAULT 1,
  created_at timestamptz NOT NULL DEFAULT now(),
  created_by uuid
);
CREATE INDEX idx_taxonomia_keywords_tipo_valor ON public.taxonomia_keywords(tipo, valor);
CREATE UNIQUE INDEX uq_taxonomia_keywords ON public.taxonomia_keywords(tipo, valor, keyword);
GRANT SELECT ON public.taxonomia_keywords TO authenticated;
GRANT ALL ON public.taxonomia_keywords TO service_role;
ALTER TABLE public.taxonomia_keywords ENABLE ROW LEVEL SECURITY;
CREATE POLICY tk_select_auth ON public.taxonomia_keywords FOR SELECT TO authenticated USING (true);
CREATE POLICY tk_insert_admin ON public.taxonomia_keywords FOR INSERT TO authenticated
  WITH CHECK (has_role(auth.uid(), 'admin'::app_role));
CREATE POLICY tk_update_admin ON public.taxonomia_keywords FOR UPDATE TO authenticated
  USING (has_role(auth.uid(), 'admin'::app_role));
CREATE POLICY tk_delete_admin ON public.taxonomia_keywords FOR DELETE TO authenticated
  USING (has_role(auth.uid(), 'admin'::app_role));

-- 2. subcategoria_suggestions_cache
CREATE TABLE public.subcategoria_suggestions_cache (
  hash text PRIMARY KEY,
  categoria text NOT NULL,
  payload jsonb NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT ON public.subcategoria_suggestions_cache TO authenticated;
GRANT ALL ON public.subcategoria_suggestions_cache TO service_role;
ALTER TABLE public.subcategoria_suggestions_cache ENABLE ROW LEVEL SECURITY;
CREATE POLICY sc_cache_select_auth ON public.subcategoria_suggestions_cache FOR SELECT TO authenticated USING (true);

-- 3. subcategoria_suggestions_feedback
CREATE TABLE public.subcategoria_suggestions_feedback (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  nombre text NOT NULL,
  categoria text NOT NULL,
  sugeridas text[] NOT NULL DEFAULT '{}',
  aceptadas text[] NOT NULL DEFAULT '{}',
  user_id uuid,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX idx_sc_feedback_categoria ON public.subcategoria_suggestions_feedback(categoria);
GRANT SELECT, INSERT ON public.subcategoria_suggestions_feedback TO authenticated;
GRANT ALL ON public.subcategoria_suggestions_feedback TO service_role;
ALTER TABLE public.subcategoria_suggestions_feedback ENABLE ROW LEVEL SECURITY;
CREATE POLICY scf_select_auth ON public.subcategoria_suggestions_feedback FOR SELECT TO authenticated USING (true);
CREATE POLICY scf_insert_auth ON public.subcategoria_suggestions_feedback FOR INSERT TO authenticated
  WITH CHECK (user_id = auth.uid() OR user_id IS NULL);
