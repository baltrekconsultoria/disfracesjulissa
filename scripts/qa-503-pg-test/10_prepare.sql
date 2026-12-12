SET request.jwt.claim.sub='00000000-0000-0000-0000-000000000001';
INSERT INTO clientes VALUES('f9000000-0000-0000-0000-000000000001','QA ONLY',true,'72696484','964611716',76347399);
INSERT INTO contratos SELECT 'SYNTHETIC-'||g,'f9000000-0000-0000-0000-000000000001',now()-interval '10 days' FROM generate_series(1,5) g;
INSERT INTO alquileres SELECT numero_contrato,cliente_id,'devuelto',70 FROM contratos;
SELECT t_assert((SELECT categoria='vip' AND contratos_12m=5 FROM clasificacion_comercial_clientes(current_date,ARRAY['f9000000-0000-0000-0000-000000000001'::uuid])),'real V2 classification derives VIP from five real contract rows');
SELECT guardar_campana_v5('3f2629f3-02ff-409a-9580-865785a4929c',jsonb_build_object('nombre','QA V5 KEVIN','objetivo','QA ONLY','descripcion','','segmentos',jsonb_build_array('vip'),'meses','[]'::jsonb,'mensaje','','plantilla','','desde',current_date::text,'hasta',(current_date+1)::text,'programacion','','estado','borrador'),NULL);
SELECT registrar_autorizacion_qa_v5('f9000000-0000-0000-0000-000000000001','3f2629f3-02ff-409a-9580-865785a4929c',1,76347399,'+51964611716','ISOLATED ONLY',now()-interval '1 minute',now()+interval '2 hours');
SELECT transicion_campana_v5('3f2629f3-02ff-409a-9580-865785a4929c',1,'en_revision');
SELECT preparar_destinatarios_v5('3f2629f3-02ff-409a-9580-865785a4929c',1,ARRAY['f9000000-0000-0000-0000-000000000001'::uuid]);
SELECT aprobar_campana_v5('3f2629f3-02ff-409a-9580-865785a4929c',1,145739,'ISOLATED ONLY');
SELECT abrir_ventana_qa_v5('3f2629f3-02ff-409a-9580-865785a4929c',1,30,true);
UPDATE campana_qa_ventanas SET id='bbacb9f5-c6b4-4e31-92d9-5379861204de';
CREATE TABLE public.t_windows AS SELECT id FROM campana_qa_ventanas;
GRANT SELECT ON public.t_windows TO service_role;
SET request.jwt.claim.sub='';
SET ROLE service_role;
SELECT t_assert(auth.uid() IS NULL AND current_user='service_role','actual service context has no end-user UUID');
DO $$ BEGIN
 BEGIN
 PERFORM consumir_ventana_qa_v5((SELECT id FROM t_windows),'3f2629f3-02ff-409a-9580-865785a4929c',1,76347399,'00000000-0000-0000-0000-000000000001');
 RAISE EXCEPTION 'FAIL expected original 42501';
 EXCEPTION WHEN insufficient_privilege THEN RAISE NOTICE 'PASS original real classification raises 42501 before consumption'; END;
END $$;
SELECT t_assert((SELECT intentos=0 AND solicitado_at IS NULL FROM campana_destinatarios),'original failure leaves recipient untouched');
SELECT t_assert((SELECT estado='abierta' AND consumida_at IS NULL FROM campana_qa_ventanas),'original failure leaves window unconsumed');
RESET ROLE;

SET request.jwt.claim.sub='00000000-0000-0000-0000-000000000001';
SELECT cerrar_ventana_qa_v5((SELECT id FROM t_windows));
