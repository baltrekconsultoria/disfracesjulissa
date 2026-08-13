-- ============ Tipos ============
DO $$ BEGIN
  CREATE TYPE public.kommo_envio_tipo AS ENUM ('ACEPTADO', 'RECIBI');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE public.kommo_envio_estado AS ENUM ('pendiente', 'procesando', 'enviado_kommo', 'error');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- ============ Tabla kommo_envios ============
CREATE TABLE IF NOT EXISTS public.kommo_envios (
  id uuid NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  numero_contrato text NOT NULL,
  tipo public.kommo_envio_tipo NOT NULL,
  alquiler_id uuid REFERENCES public.alquileres(id) ON DELETE SET NULL,
  cliente_id uuid REFERENCES public.clientes(id) ON DELETE SET NULL,
  pdf_path text,
  estado public.kommo_envio_estado NOT NULL DEFAULT 'pendiente',
  intentos integer NOT NULL DEFAULT 0,
  kommo_contact_id bigint,
  kommo_lead_id bigint,
  kommo_file_uuid text,
  kommo_version_uuid text,
  respuesta jsonb NOT NULL DEFAULT '{}'::jsonb,
  ultimo_error text,
  ultimo_intento_at timestamptz,
  enviado_kommo_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT kommo_envios_intentos_check CHECK (intentos >= 0)
);

CREATE UNIQUE INDEX IF NOT EXISTS ux_kommo_envios_contrato_tipo
  ON public.kommo_envios (numero_contrato, tipo);
CREATE INDEX IF NOT EXISTS ix_kommo_envios_estado ON public.kommo_envios (estado);
CREATE INDEX IF NOT EXISTS ix_kommo_envios_cliente ON public.kommo_envios (cliente_id);
CREATE INDEX IF NOT EXISTS ix_kommo_envios_lead ON public.kommo_envios (kommo_lead_id);
CREATE INDEX IF NOT EXISTS ix_kommo_envios_pendientes
  ON public.kommo_envios (estado, ultimo_intento_at)
  WHERE estado IN ('pendiente', 'error');

GRANT SELECT, INSERT, UPDATE ON public.kommo_envios TO authenticated;
GRANT ALL ON public.kommo_envios TO service_role;

ALTER TABLE public.kommo_envios ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS kommo_envios_select_staff ON public.kommo_envios;
CREATE POLICY kommo_envios_select_staff ON public.kommo_envios
  FOR SELECT TO authenticated
  USING (
    public.has_role(auth.uid(), 'admin'::public.app_role)
    OR public.has_permission(auth.uid(), 'alquileres', 'read')
    OR public.has_permission(auth.uid(), 'alquileres', 'write')
  );

DROP POLICY IF EXISTS kommo_envios_insert_staff ON public.kommo_envios;
CREATE POLICY kommo_envios_insert_staff ON public.kommo_envios
  FOR INSERT TO authenticated
  WITH CHECK (
    public.has_role(auth.uid(), 'admin'::public.app_role)
    OR public.has_permission(auth.uid(), 'alquileres', 'write')
  );

DROP POLICY IF EXISTS kommo_envios_update_staff ON public.kommo_envios;
CREATE POLICY kommo_envios_update_staff ON public.kommo_envios
  FOR UPDATE TO authenticated
  USING (
    public.has_role(auth.uid(), 'admin'::public.app_role)
    OR public.has_permission(auth.uid(), 'alquileres', 'write')
  )
  WITH CHECK (
    public.has_role(auth.uid(), 'admin'::public.app_role)
    OR public.has_permission(auth.uid(), 'alquileres', 'write')
  );

DROP TRIGGER IF EXISTS trg_kommo_envios_updated_at ON public.kommo_envios;
CREATE TRIGGER trg_kommo_envios_updated_at
  BEFORE UPDATE ON public.kommo_envios
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

-- ============ Cache de IDs de Kommo ============
ALTER TABLE public.clientes ADD COLUMN IF NOT EXISTS kommo_contact_id bigint;
ALTER TABLE public.clientes ADD COLUMN IF NOT EXISTS kommo_lead_id bigint;
ALTER TABLE public.alquileres ADD COLUMN IF NOT EXISTS kommo_lead_id bigint;

-- ============ Storage: bucket privado 'contratos' ============
DROP POLICY IF EXISTS contratos_select_staff ON storage.objects;
CREATE POLICY contratos_select_staff ON storage.objects
  FOR SELECT TO authenticated
  USING (
    bucket_id = 'contratos'
    AND (
      public.has_role(auth.uid(), 'admin'::public.app_role)
      OR public.has_permission(auth.uid(), 'alquileres', 'read')
      OR public.has_permission(auth.uid(), 'alquileres', 'write')
    )
  );

DROP POLICY IF EXISTS contratos_insert_staff ON storage.objects;
CREATE POLICY contratos_insert_staff ON storage.objects
  FOR INSERT TO authenticated
  WITH CHECK (
    bucket_id = 'contratos'
    AND lower(right(name, 4)) = '.pdf'
    AND (
      public.has_role(auth.uid(), 'admin'::public.app_role)
      OR public.has_permission(auth.uid(), 'alquileres', 'write')
    )
  );

DROP POLICY IF EXISTS contratos_update_staff ON storage.objects;
CREATE POLICY contratos_update_staff ON storage.objects
  FOR UPDATE TO authenticated
  USING (
    bucket_id = 'contratos'
    AND (
      public.has_role(auth.uid(), 'admin'::public.app_role)
      OR public.has_permission(auth.uid(), 'alquileres', 'write')
    )
  )
  WITH CHECK (
    bucket_id = 'contratos'
    AND lower(right(name, 4)) = '.pdf'
    AND (
      public.has_role(auth.uid(), 'admin'::public.app_role)
      OR public.has_permission(auth.uid(), 'alquileres', 'write')
    )
  );