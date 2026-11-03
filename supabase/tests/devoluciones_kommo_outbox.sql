\set ON_ERROR_STOP on
BEGIN;

-- Todas las identidades y filas de esta prueba son sintéticas y quedan en rollback.
INSERT INTO auth.users (id, instance_id, aud, role, email, encrypted_password, email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
VALUES ('11111111-1111-1111-1111-111111111111', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'qa-devoluciones@example.test', '', now(), '{}', '{"nombre_completo":"QA Devoluciones"}', now(), now());
INSERT INTO public.user_roles (user_id, role) VALUES ('11111111-1111-1111-1111-111111111111', 'admin');
INSERT INTO public.clientes (id, nombre) VALUES ('22222222-2222-2222-2222-222222222222', 'Cliente QA Devoluciones');

SELECT set_config('request.jwt.claim.sub', '11111111-1111-1111-1111-111111111111', false);
SELECT set_config('request.jwt.claim.role', 'authenticated', false);

-- Dos disfraces: recepción parcial primero, completa después; se crea un único outbox.
INSERT INTO public.contratos (numero_contrato, cliente_id, cliente_nombre_snapshot) VALUES ('QA-FULL', '22222222-2222-2222-2222-222222222222', 'Cliente QA');
INSERT INTO public.disfraces (id, nombre, created_by) VALUES
 ('33333333-3333-3333-3333-333333333331', 'Disfraz QA uno', '11111111-1111-1111-1111-111111111111'),
 ('33333333-3333-3333-3333-333333333332', 'Disfraz QA dos', '11111111-1111-1111-1111-111111111111');
INSERT INTO public.piezas (id, disfraz_id, nombre_pieza) VALUES
 ('44444444-4444-4444-4444-444444444431', '33333333-3333-3333-3333-333333333331', 'Pieza uno'),
 ('44444444-4444-4444-4444-444444444432', '33333333-3333-3333-3333-333333333332', 'Pieza dos');
INSERT INTO public.alquileres (id, disfraz_id, cliente_id, numero_contrato, user_id, kommo_lead_id) VALUES
 ('55555555-5555-5555-5555-555555555531', '33333333-3333-3333-3333-333333333331', '22222222-2222-2222-2222-222222222222', 'QA-FULL', '11111111-1111-1111-1111-111111111111', 901),
 ('55555555-5555-5555-5555-555555555532', '33333333-3333-3333-3333-333333333332', '22222222-2222-2222-2222-222222222222', 'QA-FULL', '11111111-1111-1111-1111-111111111111', 901);
SELECT public.registrar_devolucion_con_inspeccion('55555555-5555-5555-5555-555555555531', now(), 'recepción limpia', '[{"id":"44444444-4444-4444-4444-444444444431","estado":"ok"}]', false, null, null, 'media');
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM public.kommo_devolucion_outbox WHERE numero_contrato = 'QA-FULL') THEN RAISE EXCEPTION 'partial receipt created outbox'; END IF;
END $$;
SELECT public.registrar_devolucion_con_inspeccion('55555555-5555-5555-5555-555555555532', now(), null, '[{"id":"44444444-4444-4444-4444-444444444432","estado":"ok"}]', false, null, null, 'media');
DO $$ BEGIN
  IF (SELECT count(*) FROM public.kommo_devolucion_outbox WHERE numero_contrato = 'QA-FULL') <> 1 THEN RAISE EXCEPTION 'complete receipt did not create exactly one outbox'; END IF;
  IF (SELECT count(*) FROM public.movimientos WHERE disfraz_id IN ('33333333-3333-3333-3333-333333333331','33333333-3333-3333-3333-333333333332') AND tipo = 'entrada') <> 2 THEN RAISE EXCEPTION 'missing inventory entries'; END IF;
  IF (SELECT count(*) FROM public.ordenes_lavanderia WHERE disfraz_id IN ('33333333-3333-3333-3333-333333333331','33333333-3333-3333-3333-333333333332')) <> 2 THEN RAISE EXCEPTION 'missing laundry orders'; END IF;
END $$;
SELECT public.registrar_devolucion_con_inspeccion('55555555-5555-5555-5555-555555555532', now(), null, '[]', false, null, null, 'media');
DO $$ BEGIN IF (SELECT count(*) FROM public.kommo_devolucion_outbox WHERE numero_contrato = 'QA-FULL') <> 1 THEN RAISE EXCEPTION 'idempotency failed'; END IF; END $$;

-- Daño y observación explícita: el alquiler queda observado y jamás habilita outbox.
INSERT INTO public.contratos (numero_contrato, cliente_id, cliente_nombre_snapshot) VALUES ('QA-DAMAGE', '22222222-2222-2222-2222-222222222222', 'Cliente QA');
INSERT INTO public.disfraces (id, nombre, created_by) VALUES ('33333333-3333-3333-3333-333333333333', 'Disfraz QA daño', '11111111-1111-1111-1111-111111111111');
INSERT INTO public.piezas (id, disfraz_id, nombre_pieza) VALUES ('44444444-4444-4444-4444-444444444433', '33333333-3333-3333-3333-333333333333', 'Pieza daño');
INSERT INTO public.alquileres (id, disfraz_id, cliente_id, numero_contrato, user_id, kommo_lead_id) VALUES ('55555555-5555-5555-5555-555555555533', '33333333-3333-3333-3333-333333333333', '22222222-2222-2222-2222-222222222222', 'QA-DAMAGE', '11111111-1111-1111-1111-111111111111', 902);
SELECT public.registrar_devolucion_con_inspeccion('55555555-5555-5555-5555-555555555533', now(), null, '[{"id":"44444444-4444-4444-4444-444444444433","estado":"dañado","observacion":"Costura rota"}]', false, 'Costura rota', null, 'media');
DO $$ BEGIN
  IF (SELECT estado FROM public.alquileres WHERE id='55555555-5555-5555-5555-555555555533') <> 'observado' THEN RAISE EXCEPTION 'damage did not observe rental'; END IF;
  IF EXISTS (SELECT 1 FROM public.kommo_devolucion_outbox WHERE numero_contrato='QA-DAMAGE') THEN RAISE EXCEPTION 'damage created outbox'; END IF;
  IF (SELECT estado_pieza FROM public.piezas WHERE id='44444444-4444-4444-4444-444444444433') <> 'dañado' THEN RAISE EXCEPTION 'damage did not update piece'; END IF;
END $$;

-- Cutoff, claim/fencing y recuperación: el antiguo no se reclama; remoto incierto no se rearma.
UPDATE public.kommo_devolucion_outbox SET recepcion_final_at = now() - interval '2 days' WHERE numero_contrato='QA-FULL';
DO $$ DECLARE n int; BEGIN
  SELECT count(*) INTO n FROM public.claim_kommo_devolucion_outbox(gen_random_uuid(), gen_random_uuid(), now() - interval '1 day');
  IF n <> 0 THEN RAISE EXCEPTION 'cutoff claim failed'; END IF;
END $$;
UPDATE public.kommo_devolucion_outbox SET recepcion_final_at=now(), estado='pendiente' WHERE numero_contrato='QA-FULL';
DO $$ DECLARE r record; BEGIN
  SELECT * INTO r FROM public.claim_kommo_devolucion_outbox(gen_random_uuid(), gen_random_uuid(), now() - interval '1 day');
  IF r.id IS NULL OR r.claim_generation <> 1 THEN RAISE EXCEPTION 'claim failed'; END IF;
END $$;
UPDATE public.kommo_devolucion_outbox SET claim_phase='remote_attempted', updated_at=now()-interval '1 hour' WHERE numero_contrato='QA-FULL';
SELECT public.recuperar_claims_devolucion(now() + interval '1 minute');
DO $$ BEGIN IF (SELECT estado FROM public.kommo_devolucion_outbox WHERE numero_contrato='QA-FULL') <> 'verificacion_pendiente' THEN RAISE EXCEPTION 'remote claim was incorrectly rearmed'; END IF; END $$;

ROLLBACK;
