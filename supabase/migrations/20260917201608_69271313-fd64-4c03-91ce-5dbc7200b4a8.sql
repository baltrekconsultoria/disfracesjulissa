CREATE TABLE public.alquiler_pagos (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  numero_contrato text NOT NULL REFERENCES public.contratos(numero_contrato),
  monto numeric(10,2) NOT NULL CHECK (monto > 0),
  medio_pago text,
  nota text,
  registrado_por uuid,
  anulado_at timestamptz,
  anulado_por uuid,
  motivo_anulacion text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX idx_alquiler_pagos_contrato ON public.alquiler_pagos(numero_contrato);

GRANT SELECT, INSERT, UPDATE ON public.alquiler_pagos TO authenticated;
GRANT ALL ON public.alquiler_pagos TO service_role;

ALTER TABLE public.alquiler_pagos ENABLE ROW LEVEL SECURITY;

CREATE POLICY "pagos_select_autenticados" ON public.alquiler_pagos
  FOR SELECT TO authenticated USING (true);

CREATE POLICY "pagos_insert_permiso" ON public.alquiler_pagos
  FOR INSERT TO authenticated
  WITH CHECK (public.has_permission(auth.uid(), 'alquileres', 'write'));

CREATE POLICY "pagos_update_permiso" ON public.alquiler_pagos
  FOR UPDATE TO authenticated
  USING (public.has_permission(auth.uid(), 'alquileres', 'write'))
  WITH CHECK (public.has_permission(auth.uid(), 'alquileres', 'write'));

CREATE TRIGGER trg_alquiler_pagos_updated_at
  BEFORE UPDATE ON public.alquiler_pagos
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

-- Sincroniza alquileres.a_cuenta con el total pagado vigente del contrato
CREATE OR REPLACE FUNCTION public.fn_sync_a_cuenta_contrato()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE v_nc text; v_total numeric;
BEGIN
  v_nc := COALESCE(NEW.numero_contrato, OLD.numero_contrato);
  SELECT COALESCE(SUM(monto), 0) INTO v_total
    FROM public.alquiler_pagos
    WHERE numero_contrato = v_nc AND anulado_at IS NULL;
  UPDATE public.alquileres SET a_cuenta = v_total, updated_at = now()
    WHERE numero_contrato = v_nc AND COALESCE(a_cuenta, -1) IS DISTINCT FROM v_total;
  RETURN NULL;
END;
$$;

CREATE TRIGGER trg_alquiler_pagos_sync
  AFTER INSERT OR UPDATE ON public.alquiler_pagos
  FOR EACH ROW EXECUTE FUNCTION public.fn_sync_a_cuenta_contrato();

-- Backfill: un pago inicial por contrato con a_cuenta existente
INSERT INTO public.alquiler_pagos (numero_contrato, monto, medio_pago, nota, created_at)
SELECT s.numero_contrato, s.a_cuenta, s.medio_pago, 'PAGO INICIAL REGISTRADO EN EL CONTRATO', s.created_at
FROM (
  SELECT DISTINCT ON (a.numero_contrato)
         a.numero_contrato, a.a_cuenta, a.medio_pago, a.created_at
  FROM public.alquileres a
  JOIN public.contratos c ON c.numero_contrato = a.numero_contrato
  WHERE COALESCE(a.a_cuenta, 0) > 0
  ORDER BY a.numero_contrato, a.created_at
) s;