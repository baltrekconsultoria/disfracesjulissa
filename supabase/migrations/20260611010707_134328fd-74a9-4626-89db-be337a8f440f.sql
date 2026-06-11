DROP INDEX IF EXISTS public.ux_alquileres_numero_contrato;
CREATE UNIQUE INDEX ux_alquileres_numero_contrato_disfraz
  ON public.alquileres (numero_contrato, disfraz_id);