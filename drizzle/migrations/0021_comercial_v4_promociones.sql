CREATE TABLE public.promociones (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  nombre text NOT NULL,
  descripcion text,
  tipo text NOT NULL CHECK (tipo IN ('cumpleanos','clasificacion','general')),
  descuento_tipo text NOT NULL CHECK (descuento_tipo IN ('porcentaje','monto')),
  descuento_valor numeric(10,2) NOT NULL CHECK (descuento_valor > 0),
  segmentos text[] NOT NULL DEFAULT '{}',
  vigencia_inicio date,
  vigencia_fin date,
  limite_por_cliente integer NOT NULL DEFAULT 1 CHECK (limite_por_cliente >= 1),
  periodo_limite text NOT NULL DEFAULT 'anio' CHECK (periodo_limite IN ('anio','vigencia')),
  activo boolean NOT NULL DEFAULT false,
  version integer NOT NULL DEFAULT 1,
  created_by uuid,
  updated_by uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT promociones_pct_max CHECK (descuento_tipo <> 'porcentaje' OR descuento_valor <= 100),
  CONSTRAINT promociones_vigencia CHECK (vigencia_inicio IS NULL OR vigencia_fin IS NULL OR vigencia_fin >= vigencia_inicio)
);

CREATE OR REPLACE FUNCTION public.fn_promocion_version()
RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  NEW.updated_at := now();
  NEW.updated_by := auth.uid();
  NEW.version := OLD.version;
  IF (NEW.tipo, NEW.descuento_tipo, NEW.descuento_valor, NEW.segmentos, NEW.vigencia_inicio, NEW.vigencia_fin, NEW.limite_por_cliente, NEW.periodo_limite)
     IS DISTINCT FROM (OLD.tipo, OLD.descuento_tipo, OLD.descuento_valor, OLD.segmentos, OLD.vigencia_inicio, OLD.vigencia_fin, OLD.limite_por_cliente, OLD.periodo_limite) THEN
    NEW.version := OLD.version + 1;
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER trg_promocion_version BEFORE UPDATE ON public.promociones FOR EACH ROW EXECUTE FUNCTION public.fn_promocion_version();

ALTER TABLE public.promociones ENABLE ROW LEVEL SECURITY;
CREATE POLICY promociones_select ON public.promociones FOR SELECT TO authenticated USING (public.is_active_staff((select auth.uid())));
CREATE POLICY promociones_insert ON public.promociones FOR INSERT TO authenticated WITH CHECK ((select public.has_role((select auth.uid()), 'admin')));
CREATE POLICY promociones_update ON public.promociones FOR UPDATE TO authenticated USING ((select public.has_role((select auth.uid()), 'admin'))) WITH CHECK ((select public.has_role((select auth.uid()), 'admin')));

CREATE TABLE public.promocion_usos (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  cliente_id uuid NOT NULL REFERENCES public.clientes(id) ON DELETE RESTRICT,
  promocion_id uuid NOT NULL REFERENCES public.promociones(id) ON DELETE RESTRICT,
  promocion_version integer NOT NULL,
  condiciones jsonb NOT NULL,
  numero_contrato text REFERENCES public.contratos(numero_contrato) ON DELETE RESTRICT,
  periodo text NOT NULL,
  importe_original numeric(10,2) NOT NULL CHECK (importe_original >= 0),
  descuento numeric(10,2) NOT NULL CHECK (descuento >= 0 AND descuento <= importe_original),
  estado text NOT NULL DEFAULT 'aplicado' CHECK (estado IN ('aplicado','anulado_retenido','restituido')),
  aplicado_por uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  estado_at timestamptz,
  estado_por uuid,
  estado_motivo text
);
CREATE UNIQUE INDEX promocion_usos_contrato_unico ON public.promocion_usos (numero_contrato) WHERE estado <> 'restituido';
CREATE INDEX promocion_usos_cliente_idx ON public.promocion_usos (cliente_id, promocion_id, periodo);
CREATE INDEX promocion_usos_promocion_idx ON public.promocion_usos (promocion_id, created_at DESC);
ALTER TABLE public.promocion_usos ENABLE ROW LEVEL SECURITY;
CREATE POLICY promocion_usos_select ON public.promocion_usos FOR SELECT TO authenticated USING (public.is_active_staff((select auth.uid())));