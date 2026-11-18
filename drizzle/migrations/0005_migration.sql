CREATE OR REPLACE FUNCTION public.is_active_staff(_user_id uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (SELECT 1 FROM public.profiles WHERE id = _user_id AND activo = true)
$$;
REVOKE EXECUTE ON FUNCTION public.is_active_staff(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.is_active_staff(uuid) TO authenticated, service_role;

DO $$
DECLARE r record;
BEGIN
  FOR r IN SELECT * FROM (VALUES
    ('ordenes_taller','auth_select_ordenes_taller'),
    ('role_permissions','authenticated_select_role_permissions'),
    ('traslado_comentarios','traslado_comentarios_select'),
    ('traslados','traslados_select'),
    ('subcategoria_suggestions_feedback','scf_select_auth'),
    ('transferencias','transferencias_select'),
    ('transferencia_comentarios','transferencia_comentarios_select'),
    ('qrcodes','auth_select_qrcodes'),
    ('roles','authenticated_select_roles'),
    ('piezas','auth_select_piezas'),
    ('permissions','authenticated_select_permissions'),
    ('movimientos','auth_select_movimientos'),
    ('transferencia_items','transferencia_items_select'),
    ('ubicaciones','auth_select_ubicaciones'),
    ('ordenes_lavanderia','auth_select_ordenes_lavanderia')
  ) AS t(tbl, pol) LOOP
    EXECUTE format('ALTER POLICY %I ON public.%I USING (public.is_active_staff(auth.uid()))', r.pol, r.tbl);
  END LOOP;
END $$;