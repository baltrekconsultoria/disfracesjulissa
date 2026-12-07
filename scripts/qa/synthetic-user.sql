-- QA-only synthetic substitute. Reserved invalid domain, no real identity.
INSERT INTO auth.users (id, email, raw_user_meta_data)
VALUES ('00000000-0000-4000-8000-000000000001', 'qa-user@example.invalid', '{"nombre_completo":"USUARIO QA"}'::jsonb);
UPDATE public.profiles SET nombre_completo='USUARIO QA', role_id=(SELECT id FROM public.roles WHERE nombre='Administración')
WHERE id='00000000-0000-4000-8000-000000000001';
INSERT INTO public.user_roles (user_id, role)
VALUES ('00000000-0000-4000-8000-000000000001', 'admin');
