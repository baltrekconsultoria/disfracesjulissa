-- Synthetic-only fixtures on top of the REAL numbered migrations. No real customer, phone or contact.
SET request.jwt.claim.sub='00000000-0000-0000-0000-000000000001';
CREATE FUNCTION public.t_cid(n integer) RETURNS uuid LANGUAGE sql IMMUTABLE AS $$ SELECT ('c0000000-0000-4000-8000-'||lpad(n::text,12,'0'))::uuid $$;
CREATE FUNCTION public.t_tel(n integer) RETURNS text LANGUAGE sql IMMUTABLE AS $$ SELECT '+519000'||lpad(n::text,5,'0') $$;
CREATE FUNCTION public.t_ids(a integer,b integer) RETURNS uuid[] LANGUAGE sql IMMUTABLE AS $$ SELECT array_agg(public.t_cid(g)) FROM generate_series(a,b) g $$;
-- 90 active synthetic clients; 1..80 with accredited consent for their exact number, 81..90 without.
INSERT INTO public.clientes SELECT public.t_cid(g),'SINTETICO '||g,true,'SYN'||lpad(g::text,5,'0'),public.t_tel(g),910000+g FROM generate_series(1,90) g;
DO $$ DECLARE g integer; BEGIN FOR g IN 1..80 LOOP
 PERFORM public.registrar_consentimiento_v5(public.t_cid(g),NULL,'otorgado',public.t_tel(g),'FORMULARIO SINTETICO','EVIDENCIA SINTETICA','V1',now()-interval '1 day');
END LOOP; END $$;
CREATE FUNCTION public.t_campana(p_id uuid,p_nombre text,p_clientes uuid[],p_desde date DEFAULT current_date-1,p_hasta date DEFAULT current_date+2,p_promo jsonb DEFAULT NULL)
 RETURNS void LANGUAGE plpgsql AS $$
BEGIN
 PERFORM public.guardar_campana_v5(p_id,jsonb_build_object('nombre',p_nombre,'objetivo','PRUEBA AISLADA','descripcion','','segmentos','[]'::jsonb,'meses','[]'::jsonb,
  'mensaje','','plantilla','','desde',p_desde::text,'hasta',p_hasta::text,'programacion','','estado','borrador','promocion',p_promo),NULL);
 PERFORM public.transicion_campana_v5(p_id,1,'en_revision');
 PERFORM public.preparar_destinatarios_v5(p_id,1,p_clientes);
 -- Deterministic queue order for assertions only (rows of one preparation share created_at).
 UPDATE public.campana_destinatarios SET created_at=created_at+right(cliente_id::text,3)::integer*interval '1 millisecond' WHERE campana_id=p_id;
 PERFORM public.aprobar_campana_v5(p_id,1,145739,'HUELLA-SINTETICA');
END $$;
CREATE FUNCTION public.t_estado(p_campana uuid,p_n integer) RETURNS text LANGUAGE sql VOLATILE AS $$ -- volatile: must see writes made earlier in the same statement
 SELECT estado||coalesce(':'||motivo,'') FROM public.campana_destinatarios WHERE campana_id=p_campana AND cliente_id=public.t_cid(p_n) $$;
CREATE TABLE public.t_tok(k text PRIMARY KEY,id uuid,claim_token uuid);
CREATE TABLE public.t_race(k text,ok boolean);
GRANT ALL ON public.t_tok,public.t_race TO service_role;
-- Claim one recipient as the worker would and remember its token under a label.
CREATE FUNCTION public.t_claim(p_campana uuid,p_k text) RETURNS integer LANGUAGE plpgsql AS $$
DECLARE d public.campana_destinatarios;
BEGIN
 SELECT * INTO d FROM public.reclamar_destinatarios_v5(p_campana,1);
 IF d.id IS NULL THEN RETURN NULL; END IF;
 INSERT INTO public.t_tok VALUES(p_k,d.id,d.claim_token) ON CONFLICT(k) DO UPDATE SET id=excluded.id,claim_token=excluded.claim_token;
 RETURN (SELECT right(cliente_id::text,3)::integer FROM public.campana_destinatarios WHERE id=d.id);
END $$;
CREATE FUNCTION public.t_confirm(p_k text) RETURNS boolean LANGUAGE sql AS $$ SELECT public.confirmar_antes_de_envio_v5(id,claim_token) FROM public.t_tok WHERE k=p_k $$;
CREATE FUNCTION public.t_result(p_k text,p_estado text,p_detalle jsonb) RETURNS boolean LANGUAGE sql AS $$ SELECT public.registrar_resultado_v5(id,claim_token,p_estado,p_detalle) FROM public.t_tok WHERE k=p_k $$;
GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA public TO service_role;

-- A: 10 with consent + 1 without.  B: overlaps A (1) + 12.  C/D for cross-campaign race on 13.
SELECT public.t_campana('a0000000-0000-4000-8000-000000000001','CAMPANA A',public.t_ids(1,10)||public.t_cid(81));
SELECT public.t_assert((SELECT count(*) FILTER(WHERE estado='pendiente')=10 AND count(*) FILTER(WHERE estado='excluido' AND motivo='consentimiento')=1
 FROM public.campana_destinatarios WHERE campana_id='a0000000-0000-4000-8000-000000000001'),'preparation enables only accredited consent for the exact number');
