-- Synthetic-only fixtures. No real customer, phone or contact.
CREATE FUNCTION public.t_cid(n integer) RETURNS uuid LANGUAGE sql IMMUTABLE AS $$ SELECT ('c1000000-0000-4000-8000-'||lpad(n::text,12,'0'))::uuid $$;
CREATE FUNCTION public.t_tel(n integer) RETURNS text LANGUAGE sql IMMUTABLE AS $$ SELECT '+519100'||lpad(n::text,5,'0') $$;
INSERT INTO public.clientes(id,nombre,activo,dni,telefono,kommo_contact_id,acepta_datos_personales)
 SELECT public.t_cid(g),'SINTETICO '||g,true,'SYC'||lpad(g::text,5,'0'),public.t_tel(g),920000+g,true FROM generate_series(1,40) g;
CREATE TABLE public.t_race(v text);
-- A signed (or unsigned) contract sealed with the client's current phone, as the real seal trigger does.
CREATE FUNCTION public.t_contrato(p_num text,p_cliente uuid,p_firmante uuid,p_hace interval,p_estado public.alquiler_estado DEFAULT 'reservado',p_descuento numeric DEFAULT NULL)
 RETURNS void LANGUAGE plpgsql AS $$
BEGIN
 INSERT INTO public.contratos(numero_contrato,cliente_id,created_at,sellado_at,cliente_telefono_snapshot)
  SELECT p_num,p_cliente,now(),CASE WHEN p_firmante IS NOT NULL THEN now()-p_hace END,telefono FROM public.clientes WHERE id=p_cliente;
 INSERT INTO public.alquileres(numero_contrato,cliente_id,estado,total,firma_cliente,firma_cliente_at,firma_cliente_by,descuento)
  VALUES(p_num,p_cliente,p_estado,70,CASE WHEN p_firmante IS NOT NULL THEN 'data:image/png;base64,SINTETICA' END,CASE WHEN p_firmante IS NOT NULL THEN now()-p_hace END,p_firmante,p_descuento);
END $$;
-- Calls the RPC exactly as the app does: role authenticated with the staff member's identity.
CREATE FUNCTION public.t_reg(p_uid text,p_num text,p_version text DEFAULT 'CONTRATO-WHATSAPP-V1',p_texto text DEFAULT NULL) RETURNS jsonb LANGUAGE plpgsql AS $$
DECLARE r jsonb; txt text:=coalesce(p_texto,(SELECT texto FROM public.consentimiento_textos WHERE version='CONTRATO-WHATSAPP-V1'));
BEGIN
 PERFORM set_config('request.jwt.claim.sub',p_uid,true); PERFORM set_config('role','authenticated',true);
 r:=public.registrar_consentimiento_contrato_v5(p_num,p_version,txt);
 PERFORM set_config('role','none',true); PERFORM set_config('request.jwt.claim.sub','',true);
 RETURN r;
END $$;
CREATE FUNCTION public.t_como(p_uid text,p_sql text) RETURNS text LANGUAGE plpgsql AS $$
DECLARE r text;
BEGIN
 PERFORM set_config('request.jwt.claim.sub',p_uid,true); PERFORM set_config('role','authenticated',true);
 EXECUTE p_sql INTO r;
 PERFORM set_config('role','none',true); PERFORM set_config('request.jwt.claim.sub','',true);
 RETURN r;
END $$;
CREATE FUNCTION public.t_cons(n integer) RETURNS integer LANGUAGE sql VOLATILE AS $$ SELECT count(*)::integer FROM public.consentimientos_promocionales WHERE cliente_id=public.t_cid(n) $$;
CREATE FUNCTION public.t_acep() RETURNS integer LANGUAGE sql VOLATILE AS $$ SELECT count(*)::integer FROM public.consentimiento_contrato_aceptaciones $$;
