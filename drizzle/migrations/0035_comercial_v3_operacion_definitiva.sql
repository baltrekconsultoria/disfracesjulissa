-- Comercial V3: aislamiento QA por devolución exacta y selección permanente sin bloqueos de cola.
-- No activa controles, no programa tareas, no modifica devoluciones históricas ni lanza Salesbots.

CREATE FUNCTION public.claim_kommo_devolucion_outbox_exacto(
  p_owner uuid,
  p_token uuid,
  p_cutoff timestamptz,
  p_outbox uuid
)
RETURNS TABLE(id uuid, numero_contrato text, kommo_lead_id bigint, recepcion_final_at timestamptz, claim_generation bigint)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  RETURN QUERY WITH next AS (
    SELECT o.id FROM public.kommo_devolucion_outbox o
    WHERE o.id = p_outbox
      AND o.estado IN ('pendiente','error')
      AND o.recepcion_final_at >= p_cutoff
    FOR UPDATE SKIP LOCKED
  ), claimed AS (
    UPDATE public.kommo_devolucion_outbox o SET estado='procesando', intentos=o.intentos+1,
      claim_owner=p_owner, claim_token=p_token, claim_generation=o.claim_generation+1,
      claim_phase='claimed', ultimo_error=NULL
    FROM next WHERE o.id=next.id
    RETURNING o.id,o.numero_contrato,o.kommo_lead_id,o.recepcion_final_at,o.claim_generation
  ) SELECT * FROM claimed;
END $$;
REVOKE ALL ON FUNCTION public.claim_kommo_devolucion_outbox_exacto(uuid,uuid,timestamptz,uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.claim_kommo_devolucion_outbox_exacto(uuid,uuid,timestamptz,uuid) TO service_role;
COMMENT ON FUNCTION public.claim_kommo_devolucion_outbox_exacto(uuid,uuid,timestamptz,uuid) IS 'V3 QA: reclama solo la devolución autorizada, dentro del corte y con bloqueo concurrente.';

-- Recuperación tras interrupción limitada al outbox QA; nunca toca otra devolución.
CREATE FUNCTION public.recuperar_claim_devolucion_exacto(p_before timestamptz, p_outbox uuid)
RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE a integer; b integer;
BEGIN
  UPDATE public.kommo_devolucion_outbox SET estado='pendiente', claim_owner=NULL, claim_token=NULL, claim_phase='ninguna'
  WHERE id=p_outbox AND estado='procesando' AND claim_phase='claimed' AND updated_at < p_before;
  GET DIAGNOSTICS a = ROW_COUNT;
  UPDATE public.kommo_devolucion_outbox SET estado='verificacion_pendiente', ultimo_error_codigo='REMOTE_EFFECT_UNCERTAIN'
  WHERE id=p_outbox AND estado='procesando' AND claim_phase='remote_attempted' AND updated_at < p_before;
  GET DIAGNOSTICS b = ROW_COUNT;
  RETURN a+b;
END $$;
REVOKE ALL ON FUNCTION public.recuperar_claim_devolucion_exacto(timestamptz,uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.recuperar_claim_devolucion_exacto(timestamptz,uuid) TO service_role;

-- La reconciliación tiene propietario y generación propios. Un worker antiguo pierde su fence.
CREATE FUNCTION public.claim_kommo_devolucion_reconciliacion(
  p_owner uuid, p_token uuid, p_cutoff timestamptz, p_before timestamptz, p_outbox uuid DEFAULT NULL
)
RETURNS TABLE(id uuid, numero_contrato text, kommo_lead_id bigint, recepcion_final_at timestamptz, claim_generation bigint)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  RETURN QUERY WITH next AS (
    SELECT o.id FROM public.kommo_devolucion_outbox o
    WHERE o.estado='verificacion_pendiente' AND o.recepcion_final_at >= p_cutoff AND o.updated_at < p_before
      AND (p_outbox IS NULL OR o.id=p_outbox)
    ORDER BY o.updated_at FOR UPDATE SKIP LOCKED LIMIT 1
  ), claimed AS (
    UPDATE public.kommo_devolucion_outbox o SET claim_owner=p_owner, claim_token=p_token,
      claim_generation=o.claim_generation+1, claim_phase='remote_attempted'
    FROM next WHERE o.id=next.id
    RETURNING o.id,o.numero_contrato,o.kommo_lead_id,o.recepcion_final_at,o.claim_generation
  ) SELECT * FROM claimed;
END $$;
REVOKE ALL ON FUNCTION public.claim_kommo_devolucion_reconciliacion(uuid,uuid,timestamptz,timestamptz,uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.claim_kommo_devolucion_reconciliacion(uuid,uuid,timestamptz,timestamptz,uuid) TO service_role;

-- Cursor persistente de lectura: una solicitud sin respuesta no bloquea a las posteriores.
ALTER TABLE public.cumpleanos_solicitudes ADD COLUMN ultima_revision_at timestamptz;
COMMENT ON COLUMN public.cumpleanos_solicitudes.ultima_revision_at IS 'V3: última lectura sin respuesta; rota la cola sin cambiar estado ni intentos.';
CREATE FUNCTION public.cumpleanos_marcar_revision(p_id uuid, p_at timestamptz)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  UPDATE public.cumpleanos_solicitudes SET ultima_revision_at=p_at WHERE id=p_id AND estado='bot_iniciado';
  RETURN FOUND;
END $$;
REVOKE ALL ON FUNCTION public.cumpleanos_marcar_revision(uuid,timestamptz) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.cumpleanos_marcar_revision(uuid,timestamptz) TO service_role;

-- Selecciona antes del LIMIT: filas históricas, ya usadas, con cumpleaños, con solicitud abierta,
-- con Lead reutilizado o sin identidad contractual elegible no pueden ocultar devoluciones posteriores.
-- La RPC de creación existente sigue siendo la validación autoritativa bajo bloqueo.
CREATE FUNCTION public.cumpleanos_devolucion_siguiente(p_inicio timestamptz, p_outbox uuid DEFAULT NULL)
RETURNS TABLE(id uuid, numero_contrato text, kommo_lead_id bigint, recepcion_final_at timestamptz)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT o.id, o.numero_contrato, o.kommo_lead_id, o.recepcion_final_at
  FROM public.kommo_devolucion_outbox o
  JOIN public.contratos ct ON ct.numero_contrato = o.numero_contrato
  JOIN public.clientes cl ON cl.id = ct.cliente_id
  WHERE p_inicio IS NOT NULL
    AND o.estado = 'etapa_confirmada'
    AND o.recepcion_final_at >= p_inicio
    AND (p_outbox IS NULL OR o.id = p_outbox)
    AND cl.activo
    AND cl.kommo_contact_id IS NOT NULL
    AND NOT EXISTS (SELECT 1 FROM public.cliente_cumpleanos cc WHERE cc.cliente_id = cl.id)
    AND NOT EXISTS (SELECT 1 FROM public.cumpleanos_solicitudes s WHERE s.outbox_id = o.id)
    AND NOT EXISTS (
      SELECT 1 FROM public.cumpleanos_solicitudes s
      WHERE s.cliente_id = cl.id AND s.estado IN ('preparada','bot_iniciado','respuesta_candidata')
    )
    AND NOT EXISTS (
      SELECT 1 FROM public.cumpleanos_solicitudes s
      WHERE s.kommo_lead_id = o.kommo_lead_id
        AND (s.bot_iniciado_at IS NOT NULL OR s.estado IN ('preparada','bot_iniciado','respuesta_candidata'))
    )
    AND EXISTS (
      SELECT 1 FROM public.alquileres a
      WHERE a.numero_contrato = o.numero_contrato AND a.estado <> 'anulado'
    )
    AND NOT EXISTS (
      SELECT 1 FROM public.alquileres a
      WHERE a.numero_contrato = o.numero_contrato AND a.estado <> 'anulado'
        AND a.kommo_lead_id IS DISTINCT FROM o.kommo_lead_id
    )
  ORDER BY o.recepcion_final_at, o.created_at
  LIMIT 1;
$$;
REVOKE ALL ON FUNCTION public.cumpleanos_devolucion_siguiente(timestamptz,uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.cumpleanos_devolucion_siguiente(timestamptz,uuid) TO service_role;
COMMENT ON FUNCTION public.cumpleanos_devolucion_siguiente(timestamptz,uuid) IS 'V3: siguiente devolución nueva elegible; QA puede fijar un outbox exacto. No crea solicitudes ni cambia datos.';
