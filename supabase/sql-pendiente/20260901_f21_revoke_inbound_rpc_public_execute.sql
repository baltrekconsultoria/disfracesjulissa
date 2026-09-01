-- ============================================================================
-- Migración correctiva F2.1: revocar EXECUTE público de las RPC inbound.
-- Propósito: garantizar que las funciones creadas por F2.1 solo sean ejecutables
-- por service_role (y el propietario postgres). Niega ejecución a PUBLIC,
-- anon y authenticated. Documenta explícitamente el GRANT a service_role.
-- Idempotente: REVOKE/GRANT sobre el estado actual no producen cambios.
-- ============================================================================

REVOKE EXECUTE ON FUNCTION public.convert_kommo_prereserva(uuid, uuid) FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION public.convert_kommo_prereserva(uuid, uuid) FROM anon;
REVOKE EXECUTE ON FUNCTION public.convert_kommo_prereserva(uuid, uuid) FROM authenticated;
GRANT EXECUTE ON FUNCTION public.convert_kommo_prereserva(uuid, uuid) TO service_role;

REVOKE EXECUTE ON FUNCTION public.rescatar_eventos_inbound_colgados(integer) FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION public.rescatar_eventos_inbound_colgados(integer) FROM anon;
REVOKE EXECUTE ON FUNCTION public.rescatar_eventos_inbound_colgados(integer) FROM authenticated;
GRANT EXECUTE ON FUNCTION public.rescatar_eventos_inbound_colgados(integer) TO service_role;
