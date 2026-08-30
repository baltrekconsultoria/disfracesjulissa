REVOKE ALL ON FUNCTION public.fn_asegurar_contrato_identidad() FROM public, anon, authenticated;
REVOKE ALL ON FUNCTION public.fn_sellar_contrato_identidad() FROM public, anon, authenticated;
REVOKE ALL ON FUNCTION public.fn_proteger_contrato_identidad() FROM public, anon, authenticated;
REVOKE ALL ON FUNCTION public.corregir_identidad_contrato(text,text,text,text,text,text) FROM public, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.fn_asegurar_contrato_identidad() TO service_role;
GRANT EXECUTE ON FUNCTION public.fn_sellar_contrato_identidad() TO service_role;
GRANT EXECUTE ON FUNCTION public.fn_proteger_contrato_identidad() TO service_role;
GRANT EXECUTE ON FUNCTION public.corregir_identidad_contrato(text,text,text,text,text,text) TO service_role;