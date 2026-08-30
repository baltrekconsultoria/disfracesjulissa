DROP TRIGGER IF EXISTS trg_proteger_contrato_identidad ON public.contratos;

CREATE TRIGGER trg_proteger_contrato_identidad
BEFORE UPDATE ON public.contratos
FOR EACH ROW
EXECUTE FUNCTION public.fn_proteger_contrato_identidad();