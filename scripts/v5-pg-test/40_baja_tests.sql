-- BAJA revocation (synthetic only).
SET test.uid='00000000-0000-0000-0000-000000000001';
INSERT INTO public.clientes(id,activo,telefono,kommo_contact_id) VALUES
 ('e1000000-0000-0000-0000-000000000001',true,'+51911111111',2001),('e1000000-0000-0000-0000-000000000002',true,'+51911111111',2002),
 ('e1000000-0000-0000-0000-000000000003',true,'+51922222222',2003),('e1000000-0000-0000-0000-000000000004',true,'+51933333333',2004);
SELECT public.registrar_consentimiento_v5(id,NULL,'otorgado',telefono,'FORMULARIO','EVIDENCIA SINTETICA','V1',now()-interval '1 hour')
 FROM public.clientes WHERE id::text LIKE 'e1%' AND id<>'e1000000-0000-0000-0000-000000000004';
SET ROLE authenticated;
SELECT public.t_reject($q$ SELECT public.revocar_por_baja_v5('m0','+51911111111',2001,now()) $q$,'authenticated cannot call BAJA');
RESET ROLE; RESET test.uid; SET ROLE service_role;
SELECT public.t_assert((SELECT revocados=2 AND resultado='revocado' FROM public.revocar_por_baja_v5('m1','+51911111111',2001,now())),'BAJA revokes every consent of the shared number');
SELECT public.t_assert((SELECT resultado='duplicado' AND revocados=2 FROM public.revocar_por_baja_v5('m1','+51911111111',2001,now())),'same message is idempotent');
SELECT public.t_assert((SELECT resultado='sin_consentimiento' FROM public.revocar_por_baja_v5('m2','+51911111111',2001,now())),'already revoked: nothing new');
SELECT public.t_assert((SELECT resultado='sin_consentimiento' FROM public.revocar_por_baja_v5('m3','+51933333333',2004,now())),'never grants or creates consent');
SELECT public.t_reject($q$ SELECT public.revocar_por_baja_v5('m4','999',1,now()) $q$,'invalid phone rejected');
RESET ROLE; SET test.uid='00000000-0000-0000-0000-000000000001';
SELECT public.t_assert((SELECT estado='revocado' AND origen='KOMMO_BAJA' FROM public.listar_consentimientos_v5('e1000000-0000-0000-0000-000000000002') ORDER BY revision DESC LIMIT 1),'revocation recorded with origin');
SELECT public.t_assert((SELECT estado='otorgado' FROM public.listar_consentimientos_v5('e1000000-0000-0000-0000-000000000003') ORDER BY revision DESC LIMIT 1),'other numbers untouched');
SELECT public.t_assert((SELECT count(*)=2 FROM public.consentimientos_promocionales WHERE cliente_id='e1000000-0000-0000-0000-000000000001'),'no extra rows on repeated BAJA') ;
