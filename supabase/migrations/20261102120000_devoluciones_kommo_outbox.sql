-- Automatización de devolución completa. Migración preparada para revisión: no activa
-- ningún worker ni contiene IDs de etapas de Kommo.

CREATE TABLE public.devolucion_inspecciones (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  alquiler_id uuid NOT NULL UNIQUE REFERENCES public.alquileres(id) ON DELETE RESTRICT,
  -- Una recepción histórica puede tener alquiler pero no snapshot contractual.
  -- Se conserva evidencia física, pero nunca habilita outbox.
  numero_contrato text NOT NULL,
  recibido_fisicamente_at timestamptz NOT NULL,
  tiene_incidencias boolean NOT NULL,
  observacion text,
  piezas jsonb NOT NULL DEFAULT '[]'::jsonb,
  inspeccionado_por uuid NOT NULL DEFAULT auth.uid(),
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT devolucion_inspecciones_observacion CHECK (
    (tiene_incidencias AND nullif(btrim(coalesce(observacion, '')), '') IS NOT NULL)
    OR NOT tiene_incidencias
  )
);

CREATE TABLE public.kommo_devolucion_outbox (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  numero_contrato text NOT NULL UNIQUE REFERENCES public.contratos(numero_contrato) ON DELETE RESTRICT,
  kommo_lead_id bigint NOT NULL,
  recepcion_final_at timestamptz NOT NULL,
  estado text NOT NULL DEFAULT 'pendiente' CHECK (estado IN ('pendiente', 'procesando', 'verificacion_pendiente', 'etapa_confirmada', 'error', 'revision_manual')),
  intentos integer NOT NULL DEFAULT 0 CHECK (intentos >= 0),
  resultado jsonb NOT NULL DEFAULT '{}'::jsonb,
  ultimo_error_codigo text,
  ultimo_error text,
  procesado_at timestamptz,
  claim_owner uuid,
  claim_token uuid,
  claim_generation bigint NOT NULL DEFAULT 0,
  claim_phase text NOT NULL DEFAULT 'ninguna' CHECK (claim_phase IN ('ninguna', 'claimed', 'remote_attempted')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX idx_kommo_devolucion_outbox_pendientes ON public.kommo_devolucion_outbox (estado, created_at)
  WHERE estado IN ('pendiente', 'error');

ALTER TABLE public.devolucion_inspecciones ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.kommo_devolucion_outbox ENABLE ROW LEVEL SECURITY;
GRANT SELECT ON public.devolucion_inspecciones, public.kommo_devolucion_outbox TO authenticated;
GRANT ALL ON public.devolucion_inspecciones, public.kommo_devolucion_outbox TO service_role;
CREATE POLICY devolucion_inspecciones_select_staff ON public.devolucion_inspecciones FOR SELECT TO authenticated
  USING (public.has_role(auth.uid(), 'admin'::public.app_role) OR public.has_permission(auth.uid(), 'recepcion', 'read') OR public.has_permission(auth.uid(), 'recepcion', 'write'));
CREATE POLICY kommo_devolucion_outbox_select_admin ON public.kommo_devolucion_outbox FOR SELECT TO authenticated
  USING (public.has_role(auth.uid(), 'admin'::public.app_role));
CREATE TRIGGER trg_kommo_devolucion_outbox_updated_at BEFORE UPDATE ON public.kommo_devolucion_outbox
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

CREATE TABLE public.devolucion_inspeccion_rectificaciones (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  inspeccion_id uuid NOT NULL REFERENCES public.devolucion_inspecciones(id) ON DELETE RESTRICT,
  motivo text NOT NULL CHECK (length(btrim(motivo)) >= 10),
  detalle jsonb NOT NULL,
  rectificado_por uuid NOT NULL DEFAULT auth.uid(),
  created_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.devolucion_inspeccion_rectificaciones ENABLE ROW LEVEL SECURITY;
GRANT SELECT ON public.devolucion_inspeccion_rectificaciones TO authenticated;
GRANT ALL ON public.devolucion_inspeccion_rectificaciones TO service_role;
CREATE POLICY devolucion_rectificaciones_select_admin ON public.devolucion_inspeccion_rectificaciones FOR SELECT TO authenticated
  USING (public.has_role(auth.uid(), 'admin'::public.app_role));
CREATE OR REPLACE FUNCTION public.fn_bloquear_mutacion_inspeccion() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN RAISE EXCEPTION 'Las inspecciones son inmutables; use una rectificación auditable'; END $$;
CREATE TRIGGER trg_bloquear_mutacion_inspeccion BEFORE UPDATE OR DELETE ON public.devolucion_inspecciones
  FOR EACH ROW EXECUTE FUNCTION public.fn_bloquear_mutacion_inspeccion();
CREATE OR REPLACE FUNCTION public.rectificar_devolucion_inspeccion(p_inspeccion_id uuid, p_motivo text, p_detalle jsonb)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_id uuid;
BEGIN
  IF auth.uid() IS NULL OR NOT public.has_role(auth.uid(), 'admin'::public.app_role) THEN RAISE EXCEPTION 'Solo administrador'; END IF;
  IF NOT EXISTS (SELECT 1 FROM public.devolucion_inspecciones WHERE id = p_inspeccion_id) THEN RAISE EXCEPTION 'Inspección no encontrada'; END IF;
  INSERT INTO public.devolucion_inspeccion_rectificaciones(inspeccion_id,motivo,detalle) VALUES (p_inspeccion_id,p_motivo,p_detalle) RETURNING id INTO v_id;
  RETURN v_id;
END $$;

-- La única vía de escritura para la inspección es esta RPC: no se otorgan INSERT/UPDATE
-- a usuarios, por lo que el registro queda inmutable después de recepción.
CREATE OR REPLACE FUNCTION public.registrar_devolucion_con_inspeccion(
  p_alquiler_id uuid,
  p_recibido_fisicamente_at timestamptz,
  p_comentarios text DEFAULT NULL,
  p_piezas jsonb DEFAULT '[]'::jsonb,
  p_tiene_incidencias boolean DEFAULT false,
  p_observacion_incidencia text DEFAULT NULL,
  p_cobro_adicional numeric DEFAULT NULL,
  p_prioridad text DEFAULT 'media'
) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_a public.alquileres%ROWTYPE;
  v_contrato public.contratos%ROWTYPE;
  v_hay_danos boolean := false;
  v_notas text := nullif(btrim(coalesce(p_comentarios, '')), '');
  v_observacion text := nullif(btrim(coalesce(p_observacion_incidencia, '')), '');
  v_lead bigint;
  v_leads bigint[];
  v_total integer;
  v_recibidos integer;
  v_incidencias integer;
  v_final_at timestamptz;
  v_lav_abierta boolean;
  v_contrato_verificado boolean := false;
BEGIN
  IF auth.uid() IS NULL OR NOT (public.has_role(auth.uid(), 'admin'::public.app_role) OR public.has_permission(auth.uid(), 'recepcion', 'write')) THEN
    RAISE EXCEPTION 'No tiene permiso para registrar recepción';
  END IF;
  IF p_recibido_fisicamente_at IS NULL OR jsonb_typeof(p_piezas) <> 'array' THEN
    RAISE EXCEPTION 'Datos de recepción inválidos';
  END IF;

  -- Leer el contrato y bloquearlo antes de la fila individual evita el ciclo
  -- A→contrato / B→contrato cuando dos disfraces del mismo contrato llegan a la vez.
  SELECT * INTO v_a FROM public.alquileres WHERE id = p_alquiler_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'Alquiler no encontrado'; END IF;
  SELECT * INTO v_contrato FROM public.contratos WHERE numero_contrato = v_a.numero_contrato FOR UPDATE;
  v_contrato_verificado := FOUND;
  SELECT * INTO v_a FROM public.alquileres WHERE id = p_alquiler_id FOR UPDATE;
  IF v_a.estado IN ('devuelto', 'observado', 'perdido') THEN
    RETURN jsonb_build_object('skipped', true);
  END IF;

  SELECT EXISTS (SELECT 1 FROM jsonb_array_elements(p_piezas) x WHERE x->>'estado' = 'dañado') INTO v_hay_danos;
  IF v_hay_danos AND v_observacion IS NULL THEN v_observacion := 'Daño registrado en inspección de piezas'; END IF;
  IF (p_tiene_incidencias OR v_hay_danos) AND v_observacion IS NULL THEN
    RAISE EXCEPTION 'Toda incidencia requiere observación explícita';
  END IF;
  IF v_hay_danos THEN
    v_notas := concat_ws(E'\n', v_notas, 'DAÑOS: ' || v_observacion);
  END IF;
  IF coalesce(p_cobro_adicional, 0) > 0 THEN v_notas := concat_ws(E'\n', v_notas, 'Cobro adicional: S/ ' || p_cobro_adicional); END IF;

  -- Efectos operativos existentes: alquiler, piezas, entrada y lavandería.
  UPDATE public.alquileres SET estado = CASE WHEN p_tiene_incidencias OR v_hay_danos THEN 'observado'::public.alquiler_estado ELSE 'devuelto'::public.alquiler_estado END,
    fecha_devolucion_real = p_recibido_fisicamente_at, notas = v_notas WHERE id = v_a.id;
  UPDATE public.piezas p SET estado_pieza = CASE WHEN x->>'estado' = 'dañado' THEN 'dañado'::public.pieza_estado ELSE 'ok'::public.pieza_estado END,
    observaciones = nullif(x->>'observacion', '')
  FROM jsonb_array_elements(p_piezas) x WHERE p.id = (x->>'id')::uuid AND p.disfraz_id = v_a.disfraz_id;
  INSERT INTO public.devolucion_inspecciones(alquiler_id, numero_contrato, recibido_fisicamente_at, tiene_incidencias, observacion, piezas)
  VALUES (v_a.id, v_a.numero_contrato, p_recibido_fisicamente_at, p_tiene_incidencias OR v_hay_danos, v_observacion, p_piezas);
  INSERT INTO public.movimientos(disfraz_id, tipo, motivo) VALUES
    (v_a.disfraz_id, 'entrada', 'Devolución alquiler #' || left(v_a.id::text, 8) || CASE WHEN p_tiene_incidencias OR v_hay_danos THEN ' (con incidencias)' ELSE '' END || CASE WHEN v_notas IS NULL THEN '' ELSE ' — ' || v_notas END);
  SELECT EXISTS(SELECT 1 FROM public.ordenes_lavanderia WHERE disfraz_id = v_a.disfraz_id AND estado IN ('pendiente', 'en_proceso')) INTO v_lav_abierta;
  IF NOT v_lav_abierta THEN
    INSERT INTO public.ordenes_lavanderia(disfraz_id, estado, prioridad, comentarios_recepcion)
    VALUES (v_a.disfraz_id, 'pendiente', CASE WHEN p_tiene_incidencias OR v_hay_danos THEN 'alta' ELSE coalesce(p_prioridad, 'media') END::public.orden_prioridad, v_notas);
    INSERT INTO public.movimientos(disfraz_id, tipo, motivo) VALUES (v_a.disfraz_id, 'envio_lavanderia', 'Auto desde devolución alquiler #' || left(v_a.id::text, 8));
  END IF;

  -- Lock contractual rows before determining finality/outbox.
  PERFORM 1 FROM public.alquileres WHERE numero_contrato = v_a.numero_contrato FOR UPDATE;
  SELECT count(*), count(di.id), count(*) FILTER (WHERE di.tiene_incidencias), max(di.recibido_fisicamente_at)
    INTO v_total, v_recibidos, v_incidencias, v_final_at
  FROM public.alquileres a LEFT JOIN public.devolucion_inspecciones di ON di.alquiler_id = a.id
  WHERE a.numero_contrato = v_a.numero_contrato AND a.estado <> 'anulado';
  IF NOT v_contrato_verificado OR v_total = 0 OR v_recibidos <> v_total OR v_incidencias <> 0 THEN
    RETURN jsonb_build_object('skipped', false, 'eligible', false);
  END IF;
  -- Sólo vínculo contractual: cada fila debe portar el mismo Lead y cualquier envío histórico debe coincidir.
  SELECT array_agg(DISTINCT lead_id) INTO v_leads FROM (
    SELECT kommo_lead_id AS lead_id FROM public.alquileres WHERE numero_contrato = v_a.numero_contrato AND estado <> 'anulado'
    UNION SELECT kommo_lead_id FROM public.kommo_envios WHERE numero_contrato = v_a.numero_contrato
  ) q WHERE lead_id IS NOT NULL;
  IF EXISTS (SELECT 1 FROM public.alquileres WHERE numero_contrato = v_a.numero_contrato AND estado <> 'anulado' AND kommo_lead_id IS NULL)
     OR coalesce(array_length(v_leads, 1), 0) <> 1 THEN
    RETURN jsonb_build_object('skipped', false, 'eligible', false, 'motivo', 'vinculo_lead_no_verificado');
  END IF;
  v_lead := v_leads[1];
  INSERT INTO public.kommo_devolucion_outbox(numero_contrato, kommo_lead_id, recepcion_final_at)
  VALUES (v_a.numero_contrato, v_lead, v_final_at)
  ON CONFLICT (numero_contrato) DO NOTHING;
  RETURN jsonb_build_object('skipped', false, 'eligible', true, 'outbox_created', FOUND);
END $$;
REVOKE ALL ON FUNCTION public.registrar_devolucion_con_inspeccion(uuid,timestamptz,text,jsonb,boolean,text,numeric,text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.registrar_devolucion_con_inspeccion(uuid,timestamptz,text,jsonb,boolean,text,numeric,text) TO authenticated, service_role;
REVOKE ALL ON FUNCTION public.rectificar_devolucion_inspeccion(uuid,text,jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.rectificar_devolucion_inspeccion(uuid,text,jsonb) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.claim_kommo_devolucion_outbox(p_owner uuid, p_token uuid, p_cutoff timestamptz)
RETURNS TABLE(id uuid, numero_contrato text, kommo_lead_id bigint, recepcion_final_at timestamptz, claim_generation bigint)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  RETURN QUERY WITH next AS (
    SELECT o.id FROM public.kommo_devolucion_outbox o
    WHERE o.estado IN ('pendiente','error') AND o.recepcion_final_at >= p_cutoff ORDER BY o.created_at FOR UPDATE SKIP LOCKED LIMIT 1
  ), claimed AS (
    UPDATE public.kommo_devolucion_outbox o SET estado='procesando', intentos=o.intentos+1,
      claim_owner=p_owner, claim_token=p_token, claim_generation=o.claim_generation+1, claim_phase='claimed', ultimo_error=NULL
    FROM next WHERE o.id=next.id
    RETURNING o.id,o.numero_contrato,o.kommo_lead_id,o.recepcion_final_at,o.claim_generation
  ) SELECT * FROM claimed;
END $$;
CREATE OR REPLACE FUNCTION public.recuperar_claims_devolucion(p_before timestamptz)
RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE n integer;
BEGIN
  -- Sólo claims sin marca remota se pueden rearmar automáticamente.
  UPDATE public.kommo_devolucion_outbox SET estado='pendiente', claim_owner=NULL, claim_token=NULL, claim_phase='ninguna'
  WHERE estado='procesando' AND claim_phase='claimed' AND updated_at < p_before;
  GET DIAGNOSTICS n = ROW_COUNT;
  -- Remote-attempted queda para GET/revisión; nunca se rearma para PATCH.
  UPDATE public.kommo_devolucion_outbox SET estado='verificacion_pendiente', ultimo_error_codigo='REMOTE_EFFECT_UNCERTAIN'
  WHERE estado='procesando' AND claim_phase='remote_attempted' AND updated_at < p_before;
  RETURN n;
END $$;
REVOKE ALL ON FUNCTION public.claim_kommo_devolucion_outbox(uuid,uuid,timestamptz), public.recuperar_claims_devolucion(timestamptz) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.claim_kommo_devolucion_outbox(uuid,uuid,timestamptz), public.recuperar_claims_devolucion(timestamptz) TO service_role;

-- Configuración privada y fail-closed del procesador. No se inserta un stage ID.
INSERT INTO public.app_internal_config(key, value) VALUES
  ('kommo_devolucion_automatica', '{"habilitado":false,"cutoff_recepcion_final":null,"pipeline_id":null,"stage_id":null}')
ON CONFLICT (key) DO NOTHING;
