\set ON_ERROR_STOP on
-- Fixtures persist only in the disposable QA database.
INSERT INTO auth.users (id, instance_id, aud, role, email, encrypted_password, email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
VALUES ('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'qa-concurrency@example.test', '', now(), '{}', '{"nombre_completo":"QA Concurrency"}', now(), now());
INSERT INTO public.user_roles (user_id, role) VALUES ('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'admin');
INSERT INTO public.clientes (id, nombre) VALUES ('bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb', 'Cliente QA Concurrencia');
INSERT INTO public.contratos (numero_contrato, cliente_id, cliente_nombre_snapshot) VALUES
 ('QA-CONCUR-A', 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb', 'Cliente QA'),
 ('QA-CONCUR-B', 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb', 'Cliente QA');
INSERT INTO public.disfraces (id, nombre, created_by) VALUES
 ('cccccccc-cccc-cccc-cccc-cccccccccc01', 'QA concurrente A1', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa'),
 ('cccccccc-cccc-cccc-cccc-cccccccccc02', 'QA concurrente A2', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa'),
 ('cccccccc-cccc-cccc-cccc-cccccccccc03', 'QA concurrente B', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa');
INSERT INTO public.piezas (id, disfraz_id, nombre_pieza) VALUES
 ('dddddddd-dddd-dddd-dddd-dddddddddd01', 'cccccccc-cccc-cccc-cccc-cccccccccc01', 'pieza A1'),
 ('dddddddd-dddd-dddd-dddd-dddddddddd02', 'cccccccc-cccc-cccc-cccc-cccccccccc02', 'pieza A2'),
 ('dddddddd-dddd-dddd-dddd-dddddddddd03', 'cccccccc-cccc-cccc-cccc-cccccccccc03', 'pieza B');
INSERT INTO public.alquileres (id, disfraz_id, cliente_id, numero_contrato, user_id, kommo_lead_id) VALUES
 ('eeeeeeee-eeee-eeee-eeee-eeeeeeeeee01', 'cccccccc-cccc-cccc-cccc-cccccccccc01', 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb', 'QA-CONCUR-A', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 9101),
 ('eeeeeeee-eeee-eeee-eeee-eeeeeeeeee02', 'cccccccc-cccc-cccc-cccc-cccccccccc02', 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb', 'QA-CONCUR-A', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 9101),
 ('eeeeeeee-eeee-eeee-eeee-eeeeeeeeee03', 'cccccccc-cccc-cccc-cccc-cccccccccc03', 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb', 'QA-CONCUR-B', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 9102);
