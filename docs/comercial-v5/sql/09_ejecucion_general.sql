-- Comercial V5 — ejecución general MANUAL por lotes en servidor (sin cron ni programación por fecha).
-- No habilita envíos: 'campanas_envio_habilitado' sigue ausente/apagado y se exige en transición, reserva y confirmación.
-- No modifica V3, devoluciones, consentimientos, BAJA ni el circuito QA (las filas QA siguen fuera de la ejecución general).

-- 1) Los cierres automáticos del servidor (finalización/pausa) se atribuyen al administrador que lanzó la ejecución.
CREATE OR REPLACE FUNCTION public.fn_v5_campana_historial() RETURNS trigger LANGUAGE plpgsql SET search_path=public AS $$
BEGIN
 INSERT INTO public.campana_cambios(campana_id,antes,despues,user_id)
 VALUES(NEW.id, CASE WHEN TG_OP='UPDATE' THEN to_jsonb(OLD) ELSE NULL END,to_jsonb(NEW),coalesce(auth.uid(),NEW.updated_by));
 RETURN NEW;
END $$;

-- 2) Un único trabajador por campaña (arrendamiento con vencimiento). Privada: solo service_role.
CREATE TABLE public.campana_ejecuciones (
 campana_id uuid PRIMARY KEY REFERENCES public.campanas(id),
 actor uuid NOT NULL,
 worker uuid, lease_until timestamptz,
 lotes integer NOT NULL DEFAULT 0,
 ultimo_codigo text, ultimo_at timestamptz,
 created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT ALL ON public.campana_ejecuciones TO service_role;
REVOKE ALL ON public.campana_ejecuciones FROM anon, authenticated;
ALTER TABLE public.campana_ejecuciones ENABLE ROW LEVEL SECURITY; -- sin políticas: solo funciones definer y service_role
CREATE INDEX campana_dest_solicitado_idx ON public.campana_destinatarios(solicitado_at) WHERE solicitado_at IS NOT NULL;

-- 3) Límite de frecuencia comercial entre campañas (días). Ausente o inválido ⇒ 30. Rango 1–365: no se puede desactivar.
CREATE FUNCTION public._v5_frecuencia_dias() RETURNS integer LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=public AS $$
DECLARE v text;
BEGIN
 SELECT value INTO v FROM public.app_internal_config WHERE key='campanas_frecuencia_dias';
 IF v IS NULL OR v !~ '^[0-9]{1,3}$' OR v::integer NOT BETWEEN 1 AND 365 THEN RETURN 30; END IF;
 RETURN v::integer;
END $$;

CREATE FUNCTION public.fijar_frecuencia_campanas_v5(p_dias integer) RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE anterior integer;
BEGIN
 PERFORM public._v5_exigir_admin();
 IF p_dias IS NULL OR p_dias NOT BETWEEN 1 AND 365 THEN RAISE EXCEPTION 'FRECUENCIA_INVALIDA: indique entre 1 y 365 días'; END IF;
 anterior := public._v5_frecuencia_dias();
 INSERT INTO public.app_internal_config(key,value) VALUES('campanas_frecuencia_dias',p_dias::text)
  ON CONFLICT(key) DO UPDATE SET value=excluded.value,updated_at=now();
 INSERT INTO public.app_internal_config(key,value) VALUES('campanas_frecuencia_registro',jsonb_build_object('dias',p_dias,'anterior',anterior,'actor',auth.uid(),'at',now())::text)
  ON CONFLICT(key) DO UPDATE SET value=excluded.value,updated_at=now();
 RETURN p_dias;
END $$;

-- Otro mensaje promocional solicitado al mismo cliente, contacto o número dentro del límite, en OTRA campaña.
-- Cuenta solicitudes aceptadas, acreditadas, inciertas o en curso; un rechazo definitivo de Kommo no cuenta.
CREATE FUNCTION public._v5_motivo_frecuencia(p_campana uuid,p_cliente uuid,p_contacto bigint,p_telefono text) RETURNS text
 LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$
 SELECT 'frecuencia' WHERE EXISTS(SELECT 1 FROM public.campana_destinatarios o WHERE o.campana_id<>p_campana
  AND o.solicitado_at IS NOT NULL AND o.solicitado_at > now() - make_interval(days => public._v5_frecuencia_dias())
  AND o.estado IN ('procesando','solicitud_aceptada','entrega_acreditada','incierto')
  AND (o.cliente_id=p_cliente OR o.kommo_contact_id=p_contacto OR public._v5_mismo_telefono(o.telefono,p_telefono))) $$;

-- 4) Condiciones de campaña exigidas al ejecutar, al reservar y justo antes de cada lanzamiento.
CREATE FUNCTION public._v5_motivo_ejecucion(p_id uuid) RETURNS text LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=public AS $$
DECLARE camp public.campanas; a public.campana_aprobaciones; pr public.promociones; hoy date := (now() AT TIME ZONE 'America/Lima')::date;
BEGIN
 SELECT * INTO camp FROM public.campanas WHERE id=p_id;
 IF NOT FOUND THEN RETURN 'CAMPANA_INEXISTENTE'; END IF;
 IF NOT public._v5_envio_habilitado() THEN RETURN 'ENVIO_DESHABILITADO'; END IF;
 SELECT * INTO a FROM public.campana_aprobaciones WHERE id=public._v5_aprobacion_vigente(p_id);
 IF NOT FOUND THEN RETURN 'APROBACION_INVALIDA'; END IF;
 IF hoy < (camp.contenido->>'desde')::date OR hoy > (camp.contenido->>'hasta')::date THEN RETURN 'FUERA_DE_VIGENCIA'; END IF;
 IF camp.promocion_id IS DISTINCT FROM a.promocion_id THEN RETURN 'PROMOCION_CAMBIO'; END IF;
 IF camp.promocion_id IS NOT NULL THEN
  SELECT * INTO pr FROM public.promociones WHERE id=camp.promocion_id;
  IF NOT FOUND OR NOT pr.activo OR (pr.vigencia_fin IS NOT NULL AND pr.vigencia_fin<hoy) OR pr.version IS DISTINCT FROM a.promocion_version THEN RETURN 'PROMOCION_CAMBIO'; END IF;
 END IF;
 RETURN NULL;
END $$;

-- 5) Transiciones: ejecución directa desde «aprobada» (sin programación), con registro del responsable.
CREATE OR REPLACE FUNCTION public.transicion_campana_v5(p_id uuid,p_revision integer,p_estado text,p_programada timestamptz DEFAULT NULL)
 RETURNS public.campanas LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE camp public.campanas; r public.campanas; ok boolean; m text;
BEGIN
 PERFORM public._v5_exigir_admin();
 SELECT * INTO camp FROM public.campanas WHERE id=p_id FOR UPDATE;
 IF NOT FOUND OR camp.revision IS DISTINCT FROM p_revision THEN RAISE EXCEPTION 'CAMPAÑA_CAMBIO: vuelva a consultar'; END IF;
 ok := (camp.estado,p_estado) IN (('borrador','en_revision'),('en_revision','borrador'),('aprobada','programada'),('programada','aprobada'),
  ('aprobada','en_ejecucion'),('programada','en_ejecucion'),('en_ejecucion','pausada'),('pausada','en_ejecucion'),('en_ejecucion','finalizada'),('pausada','finalizada'))
  OR (p_estado='cancelada' AND camp.estado IN ('en_revision','aprobada','programada','en_ejecucion','pausada'));
 IF NOT ok THEN RAISE EXCEPTION 'Transición no permitida: % → %',camp.estado,p_estado; END IF;
 IF p_estado IN ('programada','en_ejecucion') AND public._v5_aprobacion_vigente(p_id) IS NULL THEN RAISE EXCEPTION 'Aprobación inexistente o invalidada'; END IF;
 IF p_estado='programada' AND (p_programada IS NULL OR p_programada<=now()) THEN RAISE EXCEPTION 'Programación futura obligatoria'; END IF;
 IF p_estado='en_ejecucion' THEN
  m := public._v5_motivo_ejecucion(p_id);
  IF m='ENVIO_DESHABILITADO' THEN RAISE EXCEPTION 'ENVIO_DESHABILITADO: la ejecución real no está autorizada'; END IF;
  IF m IS NOT NULL THEN RAISE EXCEPTION '%: la campaña no puede ejecutarse',m; END IF;
  IF camp.estado<>'pausada' AND NOT EXISTS(SELECT 1 FROM public.campana_destinatarios WHERE campana_id=p_id AND campana_revision=camp.revision
   AND estado='pendiente' AND qa_autorizacion_id IS NULL) THEN RAISE EXCEPTION 'SIN_PENDIENTES: no hay destinatarios pendientes'; END IF;
  INSERT INTO public.campana_ejecuciones(campana_id,actor,ultimo_codigo,ultimo_at) VALUES(p_id,auth.uid(),'INICIADA',now())
   ON CONFLICT(campana_id) DO UPDATE SET actor=excluded.actor,ultimo_codigo='REANUDADA',ultimo_at=now(),updated_at=now();
 END IF;
 IF p_estado='finalizada' AND EXISTS(SELECT 1 FROM public.campana_destinatarios WHERE campana_id=p_id AND estado='procesando') THEN RAISE EXCEPTION 'Hay destinatarios en proceso'; END IF;
 -- Cancel/finish stops only what Kommo has not accepted; accepted/uncertain stay as evidence.
 IF p_estado IN ('cancelada','finalizada') THEN
  UPDATE public.campana_destinatarios SET estado='cancelado',motivo=p_estado,updated_at=now() WHERE campana_id=p_id AND estado='pendiente';
 END IF;
 IF p_estado='cancelada' THEN
  -- Reservados sin solicitud a Kommo: se cancelan ya (la confirmación previa al envío los rechaza).
  UPDATE public.campana_destinatarios SET estado='cancelado',motivo='cancelada',claim_token=NULL,updated_at=now()
   WHERE campana_id=p_id AND estado='procesando' AND solicitado_at IS NULL AND qa_autorizacion_id IS NULL;
  -- Solicitud posiblemente emitida por un trabajador interrumpido: incierto, nunca se repite.
  UPDATE public.campana_destinatarios SET estado='incierto',motivo='TRABAJADOR_INTERRUMPIDO',claim_token=NULL,updated_at=now()
   WHERE campana_id=p_id AND estado='procesando' AND solicitado_at IS NOT NULL AND qa_autorizacion_id IS NULL AND solicitado_at < now()-interval '10 minutes';
 END IF;
 UPDATE public.campanas SET estado=p_estado,programada_para=CASE WHEN p_estado='programada' THEN p_programada WHEN p_estado IN ('aprobada','cancelada') THEN NULL ELSE programada_para END,
  updated_by=auth.uid(),updated_at=now() WHERE id=p_id RETURNING * INTO r;
 RETURN r;
END $$;

-- 6) Reserva: mismas validaciones + condiciones de campaña + frecuencia. Evalúa como máximo 25 filas por llamada.
CREATE OR REPLACE FUNCTION public.reclamar_destinatarios_v5(p_campana uuid,p_limite integer)
 RETURNS SETOF public.campana_destinatarios LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
#variable_conflict use_variable
DECLARE camp public.campanas; ap uuid; d public.campana_destinatarios; motivo text; n integer:=0; vistos integer:=0;
BEGIN
 IF NOT public._v5_envio_habilitado() THEN RETURN; END IF;
 SELECT * INTO camp FROM public.campanas WHERE id=p_campana FOR SHARE;
 IF NOT FOUND OR camp.estado<>'en_ejecucion' THEN RETURN; END IF;
 IF public._v5_motivo_ejecucion(p_campana) IS NOT NULL THEN RETURN; END IF;
 ap := public._v5_aprobacion_vigente(p_campana);
 IF ap IS NULL THEN RETURN; END IF;
 FOR d IN SELECT * FROM public.campana_destinatarios WHERE campana_id=p_campana AND aprobacion_id=ap AND estado='pendiente' AND qa_autorizacion_id IS NULL
  ORDER BY created_at,id FOR UPDATE SKIP LOCKED LOOP
  EXIT WHEN n>=least(greatest(p_limite,1),50) OR vistos>=25;
  vistos := vistos+1;
  motivo := public._v5_motivo_destinatario(d.cliente_id,d.kommo_contact_id,d.telefono,d.consentimiento_id,public._v5_segmentos(camp.contenido));
  IF motivo IS NULL AND EXISTS(SELECT 1 FROM public.campana_destinatarios o WHERE o.campana_id=p_campana AND o.id<>d.id
   AND o.estado IN ('procesando','solicitud_aceptada','entrega_acreditada','incierto')
   AND (o.cliente_id=d.cliente_id OR public._v5_mismo_telefono(o.telefono,d.telefono) OR o.kommo_contact_id=d.kommo_contact_id)) THEN motivo:='duplicado_envio'; END IF;
  IF motivo IS NULL THEN motivo := public._v5_motivo_frecuencia(p_campana,d.cliente_id,d.kommo_contact_id,d.telefono); END IF;
  IF motivo IS NOT NULL THEN
   UPDATE public.campana_destinatarios SET estado='excluido',motivo=motivo,updated_at=now() WHERE id=d.id;
  ELSE
   UPDATE public.campana_destinatarios SET estado='procesando',claim_token=gen_random_uuid(),reclamado_at=now(),intentos=intentos+1,updated_at=now()
    WHERE id=d.id RETURNING * INTO d;
   n := n+1; RETURN NEXT d;
  END IF;
 END LOOP;
END $$;

-- 7) Confirmación inmediatamente anterior al lanzamiento. Las filas QA siguen rechazadas aquí (circuito propio).
CREATE OR REPLACE FUNCTION public.confirmar_antes_de_envio_v5(p_dest uuid,p_token uuid) RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
#variable_conflict use_variable
DECLARE d public.campana_destinatarios; camp public.campanas; motivo text;
BEGIN
 SELECT * INTO d FROM public.campana_destinatarios WHERE id=p_dest FOR UPDATE;
 IF NOT FOUND OR d.qa_autorizacion_id IS NOT NULL THEN RETURN false; END IF;
 IF d.estado<>'procesando' OR d.claim_token IS DISTINCT FROM p_token OR d.solicitado_at IS NOT NULL THEN RETURN false; END IF;
 SELECT * INTO camp FROM public.campanas WHERE id=d.campana_id;
 IF camp.estado<>'en_ejecucion' OR public._v5_motivo_ejecucion(camp.id) IS NOT NULL OR public._v5_aprobacion_vigente(camp.id) IS DISTINCT FROM d.aprobacion_id THEN
  UPDATE public.campana_destinatarios SET estado=CASE WHEN camp.estado IN ('cancelada','finalizada') THEN 'cancelado' ELSE 'pendiente' END,
   claim_token=NULL,updated_at=now() WHERE id=d.id;
  RETURN false;
 END IF;
 motivo := public._v5_motivo_destinatario(d.cliente_id,d.kommo_contact_id,d.telefono,d.consentimiento_id,public._v5_segmentos(camp.contenido));
 IF motivo IS NULL THEN
  -- Dos campañas simultáneas no pueden confirmar al mismo número o contacto: se serializan aquí.
  PERFORM pg_advisory_xact_lock(hashtextextended('v5_frecuencia_tel:'||coalesce(public._v5_normalizar_telefono(d.telefono),d.telefono,''),5));
  PERFORM pg_advisory_xact_lock(hashtextextended('v5_frecuencia_con:'||coalesce(d.kommo_contact_id::text,''),5));
  motivo := public._v5_motivo_frecuencia(d.campana_id,d.cliente_id,d.kommo_contact_id,d.telefono);
 END IF;
 IF motivo IS NOT NULL THEN
  UPDATE public.campana_destinatarios SET estado='excluido',motivo=motivo,claim_token=NULL,updated_at=now() WHERE id=d.id; RETURN false;
 END IF;
 UPDATE public.campana_destinatarios SET solicitado_at=now(),updated_at=now() WHERE id=d.id; -- marca posible efecto remoto
 RETURN true;
END $$;

-- 7b) Resultado: un rechazo acreditado como no recibido (HTTP 429) vuelve a pendiente SIN marca de solicitud,
-- para que pueda confirmarse de nuevo; lo incierto sigue siendo terminal.
CREATE OR REPLACE FUNCTION public.registrar_resultado_v5(p_dest uuid,p_token uuid,p_estado text,p_detalle jsonb)
 RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE d public.campana_destinatarios;
BEGIN
 IF p_estado NOT IN ('solicitud_aceptada','error_definitivo','incierto','pendiente') THEN RAISE EXCEPTION 'Resultado no permitido'; END IF;
 SELECT * INTO d FROM public.campana_destinatarios WHERE id=p_dest FOR UPDATE;
 IF NOT FOUND OR d.estado<>'procesando' OR d.claim_token IS DISTINCT FROM p_token THEN RETURN false; END IF;
 IF p_estado='pendiente' AND d.solicitado_at IS NOT NULL AND coalesce(p_detalle->>'no_recibido','')<>'true' THEN p_estado:='incierto'; END IF;
 -- QA nunca vuelve a pendiente: incluso un 429 o una no recepción acreditada consume su único intento.
 IF d.qa_autorizacion_id IS NOT NULL AND p_estado='pendiente' THEN p_estado:='error_definitivo'; END IF;
 UPDATE public.campana_destinatarios SET estado=p_estado,claim_token=NULL,resultado=resultado||jsonb_build_object('ultimo',coalesce(p_detalle,'{}'::jsonb),'at',now()),
  solicitado_at=CASE WHEN p_estado='pendiente' THEN NULL ELSE solicitado_at END,
  motivo=CASE WHEN p_estado IN ('error_definitivo','incierto') THEN coalesce(p_detalle->>'codigo',p_estado) ELSE motivo END,updated_at=now() WHERE id=d.id;
 IF d.qa_autorizacion_id IS NOT NULL THEN
  UPDATE public.campana_qa_autorizaciones SET resultado=p_estado WHERE id=d.qa_autorizacion_id AND destinatario_id=d.id;
 END IF;
 RETURN true;
END $$;

-- 8) Trabajador (solo service_role). Toma o renueva el arrendamiento; al tomarlo recupera reservas huérfanas.
CREATE FUNCTION public.iniciar_lote_v5(p_campana uuid,p_worker uuid,p_ttl integer DEFAULT 240) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE camp public.campanas; e public.campana_ejecuciones; m text; nuevo boolean; pend integer; rec integer:=0; inc integer:=0;
BEGIN
 IF p_worker IS NULL THEN RETURN jsonb_build_object('ok',false,'codigo','TRABAJADOR_INVALIDO'); END IF;
 SELECT * INTO camp FROM public.campanas WHERE id=p_campana FOR UPDATE;
 IF NOT FOUND THEN RETURN jsonb_build_object('ok',false,'codigo','CAMPANA_INEXISTENTE'); END IF;
 SELECT * INTO e FROM public.campana_ejecuciones WHERE campana_id=p_campana FOR UPDATE;
 IF NOT FOUND THEN RETURN jsonb_build_object('ok',false,'codigo','SIN_EJECUCION'); END IF;
 IF camp.estado<>'en_ejecucion' THEN
  UPDATE public.campana_ejecuciones SET worker=NULL,lease_until=NULL,updated_at=now() WHERE campana_id=p_campana AND worker=p_worker;
  RETURN jsonb_build_object('ok',false,'codigo','NO_EN_EJECUCION','estado',camp.estado);
 END IF;
 IF e.worker IS NOT NULL AND e.worker<>p_worker AND e.lease_until>now() THEN RETURN jsonb_build_object('ok',false,'codigo','OCUPADO'); END IF;
 nuevo := e.worker IS DISTINCT FROM p_worker;
 m := public._v5_motivo_ejecucion(p_campana);
 IF m IS NOT NULL THEN -- interruptor apagado, vigencia vencida o aprobación/promoción cambiada: pausa automática
  UPDATE public.campanas SET estado='pausada',updated_by=e.actor,updated_at=now() WHERE id=p_campana;
  UPDATE public.campana_ejecuciones SET worker=NULL,lease_until=NULL,ultimo_codigo=m,ultimo_at=now(),updated_at=now() WHERE campana_id=p_campana;
  RETURN jsonb_build_object('ok',false,'codigo',m,'estado','pausada');
 END IF;
 IF nuevo THEN
  UPDATE public.campana_destinatarios SET estado='pendiente',claim_token=NULL,updated_at=now()
   WHERE campana_id=p_campana AND estado='procesando' AND qa_autorizacion_id IS NULL AND solicitado_at IS NULL;
  GET DIAGNOSTICS rec=ROW_COUNT;
  UPDATE public.campana_destinatarios SET estado='incierto',motivo='TRABAJADOR_INTERRUMPIDO',claim_token=NULL,
   resultado=resultado||jsonb_build_object('ultimo',jsonb_build_object('codigo','TRABAJADOR_INTERRUMPIDO'),'at',now()),updated_at=now()
   WHERE campana_id=p_campana AND estado='procesando' AND qa_autorizacion_id IS NULL AND solicitado_at IS NOT NULL;
  GET DIAGNOSTICS inc=ROW_COUNT;
 END IF;
 UPDATE public.campana_ejecuciones SET worker=p_worker,lease_until=now()+make_interval(secs => least(greatest(coalesce(p_ttl,240),30),600)),
  lotes=lotes+CASE WHEN nuevo THEN 1 ELSE 0 END,updated_at=now() WHERE campana_id=p_campana;
 SELECT count(*) INTO pend FROM public.campana_destinatarios WHERE campana_id=p_campana AND campana_revision=camp.revision AND estado='pendiente' AND qa_autorizacion_id IS NULL;
 RETURN jsonb_build_object('ok',true,'pendientes',pend,'recuperados',rec,'inciertos_recuperados',inc);
END $$;

-- Libera el arrendamiento; pausa por incidencia o finaliza automáticamente cuando no queda nada por procesar.
CREATE FUNCTION public.cerrar_lote_v5(p_campana uuid,p_worker uuid,p_accion text,p_codigo text) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE camp public.campanas; e public.campana_ejecuciones; pend integer; proc integer; codigo text := left(coalesce(p_codigo,'LOTE'),80);
BEGIN
 IF p_accion IS NULL OR p_accion NOT IN ('liberar','pausar') THEN RAISE EXCEPTION 'Acción no permitida'; END IF;
 SELECT * INTO camp FROM public.campanas WHERE id=p_campana FOR UPDATE;
 SELECT * INTO e FROM public.campana_ejecuciones WHERE campana_id=p_campana FOR UPDATE;
 IF camp.id IS NULL OR e.campana_id IS NULL OR e.worker IS DISTINCT FROM p_worker THEN RETURN jsonb_build_object('ok',false,'codigo','NO_PROPIETARIO'); END IF;
 SELECT count(*) FILTER (WHERE estado='pendiente' AND qa_autorizacion_id IS NULL),count(*) FILTER (WHERE estado='procesando') INTO pend,proc
  FROM public.campana_destinatarios WHERE campana_id=p_campana AND campana_revision=camp.revision;
 IF camp.estado='en_ejecucion' AND p_accion='pausar' THEN
  UPDATE public.campanas SET estado='pausada',updated_by=e.actor,updated_at=now() WHERE id=p_campana RETURNING * INTO camp;
 ELSIF camp.estado='en_ejecucion' AND pend=0 AND proc=0 THEN
  UPDATE public.campana_destinatarios SET estado='cancelado',motivo='finalizada',updated_at=now() WHERE campana_id=p_campana AND estado='pendiente';
  UPDATE public.campanas SET estado='finalizada',updated_by=e.actor,updated_at=now() WHERE id=p_campana RETURNING * INTO camp;
  codigo := 'FINALIZADA';
 END IF;
 UPDATE public.campana_ejecuciones SET worker=NULL,lease_until=NULL,ultimo_codigo=codigo,ultimo_at=now(),updated_at=now() WHERE campana_id=p_campana;
 RETURN jsonb_build_object('ok',true,'estado',camp.estado,'pendientes',pend,'procesando',proc,'codigo',codigo);
END $$;

-- 9) Lectura administrativa para la pantalla: interruptor, frecuencia, trabajador, bloqueo y exclusiones por motivo.
CREATE FUNCTION public.estado_ejecucion_campana_v5(p_id uuid DEFAULT NULL) RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=public AS $$
DECLARE camp public.campanas; e public.campana_ejecuciones; r jsonb;
BEGIN
 PERFORM public._v5_exigir_admin();
 r := jsonb_build_object('envio_habilitado',public._v5_envio_habilitado(),'frecuencia_dias',public._v5_frecuencia_dias());
 IF p_id IS NULL THEN RETURN r; END IF;
 SELECT * INTO camp FROM public.campanas WHERE id=p_id;
 IF NOT FOUND THEN RAISE EXCEPTION 'Campaña inexistente'; END IF;
 SELECT * INTO e FROM public.campana_ejecuciones WHERE campana_id=p_id;
 RETURN r || jsonb_build_object('estado',camp.estado,'revision',camp.revision,
  'trabajador_activo',coalesce(e.worker IS NOT NULL AND e.lease_until>now(),false),
  'ultimo_codigo',e.ultimo_codigo,'ultimo_at',e.ultimo_at,'lotes',coalesce(e.lotes,0),
  'bloqueo',CASE WHEN camp.estado IN ('aprobada','programada','en_ejecucion','pausada') THEN public._v5_motivo_ejecucion(p_id) END,
  'pendientes',(SELECT count(*) FROM public.campana_destinatarios WHERE campana_id=p_id AND campana_revision=camp.revision AND estado='pendiente' AND qa_autorizacion_id IS NULL),
  'exclusiones',coalesce((SELECT jsonb_object_agg(m,n) FROM (SELECT coalesce(motivo,'sin_motivo') m,count(*) n FROM public.campana_destinatarios
    WHERE campana_id=p_id AND campana_revision=camp.revision AND estado='excluido' GROUP BY 1) x),'{}'::jsonb));
END $$;

REVOKE ALL ON FUNCTION public._v5_frecuencia_dias(), public._v5_motivo_frecuencia(uuid,uuid,bigint,text), public._v5_motivo_ejecucion(uuid),
 public.iniciar_lote_v5(uuid,uuid,integer), public.cerrar_lote_v5(uuid,uuid,text,text),
 public.fijar_frecuencia_campanas_v5(integer), public.estado_ejecucion_campana_v5(uuid) FROM public, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.iniciar_lote_v5(uuid,uuid,integer), public.cerrar_lote_v5(uuid,uuid,text,text) TO service_role;
GRANT EXECUTE ON FUNCTION public.fijar_frecuencia_campanas_v5(integer), public.estado_ejecucion_campana_v5(uuid) TO authenticated, service_role;
