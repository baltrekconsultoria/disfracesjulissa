
-- Enums for disfraz
CREATE TYPE public.disfraz_categoria AS ENUM ('infantil', 'adulto', 'unisex', 'accesorios', 'otros');
CREATE TYPE public.disfraz_estado AS ENUM ('disponible', 'alquilado', 'en_lavanderia', 'en_taller', 'dañado');

-- Main table
CREATE TABLE public.disfraces (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  codigo TEXT UNIQUE NOT NULL,
  nombre TEXT NOT NULL,
  categoria disfraz_categoria NOT NULL DEFAULT 'otros',
  talla TEXT,
  color_principal TEXT,
  descripcion TEXT,
  estado disfraz_estado NOT NULL DEFAULT 'disponible',
  imagen_url TEXT,
  notas TEXT,
  activo BOOLEAN NOT NULL DEFAULT true,
  fecha_alta TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
  fecha_baja TIMESTAMP WITH TIME ZONE,
  created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
  updated_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now()
);

-- Indexes for performance with 40k+ rows
CREATE INDEX idx_disfraces_codigo ON public.disfraces (codigo);
CREATE INDEX idx_disfraces_nombre ON public.disfraces USING gin (to_tsvector('spanish', nombre));
CREATE INDEX idx_disfraces_categoria ON public.disfraces (categoria);
CREATE INDEX idx_disfraces_estado ON public.disfraces (estado);
CREATE INDEX idx_disfraces_activo ON public.disfraces (activo);
CREATE INDEX idx_disfraces_activo_estado ON public.disfraces (activo, estado);

-- Updated_at trigger
CREATE OR REPLACE FUNCTION public.update_updated_at_column()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql SET search_path = public;

CREATE TRIGGER update_disfraces_updated_at
  BEFORE UPDATE ON public.disfraces
  FOR EACH ROW
  EXECUTE FUNCTION public.update_updated_at_column();

-- Enable RLS
ALTER TABLE public.disfraces ENABLE ROW LEVEL SECURITY;

-- Temporary public access policies (to be replaced with auth-based policies)
CREATE POLICY "Allow public read disfraces"
  ON public.disfraces FOR SELECT
  USING (true);

CREATE POLICY "Allow public insert disfraces"
  ON public.disfraces FOR INSERT
  WITH CHECK (true);

CREATE POLICY "Allow public update disfraces"
  ON public.disfraces FOR UPDATE
  USING (true);

CREATE POLICY "Allow public delete disfraces"
  ON public.disfraces FOR DELETE
  USING (true);
