ALTER TABLE public.alquileres
  ADD COLUMN IF NOT EXISTS contrato_generado_at timestamptz NULL;

UPDATE public.alquileres
   SET contrato_generado_at = COALESCE(fecha_salida, created_at)
 WHERE contrato_generado_at IS NULL
   AND (requiere_traslado = false OR estado IN ('devuelto','observado','perdido','vencido'));