REVOKE EXECUTE ON FUNCTION public.convert_kommo_prereserva(uuid, uuid) FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION public.convert_kommo_prereserva(uuid, uuid) FROM anon;
REVOKE EXECUTE ON FUNCTION public.convert_kommo_prereserva(uuid, uuid) FROM authenticated;
GRANT EXECUTE ON FUNCTION public.convert_kommo_prereserva(uuid, uuid) TO service_role;

REVOKE EXECUTE ON FUNCTION public.rescatar_eventos_inbound_colgados(integer) FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION public.rescatar_eventos_inbound_colgados(integer) FROM anon;
REVOKE EXECUTE ON FUNCTION public.rescatar_eventos_inbound_colgados(integer) FROM authenticated;
GRANT EXECUTE ON FUNCTION public.rescatar_eventos_inbound_colgados(integer) TO service_role;