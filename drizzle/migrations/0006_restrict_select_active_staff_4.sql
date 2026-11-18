ALTER POLICY "sc_cache_select_auth" ON public.subcategoria_suggestions_cache USING (public.is_active_staff(auth.uid()));
ALTER POLICY "auth_select_disfraz_fotos" ON public.disfraz_fotos USING (public.is_active_staff(auth.uid()));
ALTER POLICY "drive_folders_default_select_auth" ON public.drive_folders_default USING (public.is_active_staff(auth.uid()));
ALTER POLICY "auth_select_disfraces" ON public.disfraces USING (public.is_active_staff(auth.uid()));