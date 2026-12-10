-- Comercial V4 etapa 2 — parte 2 (NO aplicada en remoto; probada en PostgreSQL aislado).
-- Creación transaccional del contrato con consumo atómico del beneficio.

-- 1) Importes por contrato (repetidos en cada fila, igual que total/a_cuenta). Históricos quedan NULL.
ALTER TABLE public.alquileres
  ADD COLUMN importe_original numeric(10,2),
  ADD COLUMN descuento numeric(10,2),
  ADD COLUMN promocion_uso_id uuid REFERENCES public.promocion_usos(id) ON DELETE RESTRICT;
CREATE INDEX alquileres_promocion_uso_idx ON public.alquileres (promocion_uso_id) WHERE promocion_uso_id IS NOT NULL;

-- 2) Idempotencia: una clave por intento de creación desde el asistente.
CREATE TABLE public.contrato_creaciones (
  clave uuid PRIMARY KEY,
  numero_contrato text NOT NULL,
  creado_por uuid NOT NULL,
  resultado jsonb NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.contrato_creaciones ENABLE ROW LEVEL SECURITY;

-- 3) Evaluación servidor (mismas reglas que src/lib/comercial/promociones.ts). NULL = elegible.
CREATE OR REPLACE FUNCTION public._promocion_motivo(p public.promociones, p_cliente uuid, p_hoy date, p_categoria text)
RETURNS text LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE _periodo text := CASE WHEN p.periodo_limite = 'anio' THEN to_char(p_hoy, 'YYYY') ELSE 'vigencia' END;
        _mes smallint; _usados int;
BEGIN
  IF NOT p.activo THEN RETURN 'inactiva'; END IF;
  IF (p.vigencia_inicio IS NOT NULL AND p_hoy < p.vigencia_inicio) OR (p.vigencia_fin IS NOT NULL AND p_hoy > p.vigencia_fin) THEN RETURN 'fuera_de_vigencia'; END IF;
  IF p_categoria IN ('pendiente_revision','excluido','archivado') AND p.tipo <> 'general' THEN RETURN 'clasificacion_no_elegible'; END IF;
  IF p.tipo = 'cumpleanos' THEN
    SELECT mes INTO _mes FROM public.cliente_cumpleanos WHERE cliente_id = p_cliente;
    IF _mes IS NULL THEN RETURN 'sin_cumpleanos_confirmado'; END IF;
    IF _mes <> extract(month FROM p_hoy) THEN RETURN 'fuera_del_mes'; END IF;
  END IF;
  IF p.tipo = 'clasificacion' AND (p_categoria IS NULL OR NOT p_categoria = ANY(p.segmentos)) THEN RETURN 'segmento_no_elegible'; END IF;
  IF p.tipo <> 'clasificacion' AND cardinality(p.segmentos) > 0 AND (p_categoria IS NULL OR NOT p_categoria = ANY(p.segmentos)) THEN RETURN 'segmento_no_elegible'; END IF;
  SELECT count(*) INTO _usados FROM public.promocion_usos u
   WHERE u.cliente_id = p_cliente AND u.promocion_id = p.id AND u.periodo = _periodo AND u.estado <> 'restituido';
  IF _usados >= p.limite_por_cliente THEN RETURN 'limite_utilizado'; END IF;
  RETURN NULL;
END $$;
REVOKE ALL ON FUNCTION public._promocion_motivo(public.promociones, uuid, date, text) FROM PUBLIC, anon, authenticated;

-- 4) Creación atómica. p_promocion = NULL (sin promoción) o
--    {"id","version","importe_original","descuento","total"} tal como el usuario los vio.
CREATE OR REPLACE FUNCTION public.crear_contrato_transaccional(p_clave uuid, p_payload jsonb, p_promocion jsonb DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  _uid uuid := auth.uid();
  _hoy date := (now() AT TIME ZONE 'America/Lima')::date;
  _prev jsonb; _items jsonb := p_payload->'items'; _it jsonb; _i int := 0;
  _num text; _row_id uuid; _ids uuid[] := '{}';
  _orig numeric(10,2) := round(coalesce((p_payload->>'total')::numeric, 0), 2);
  _acuenta numeric(10,2) := round(coalesce((p_payload->>'a_cuenta')::numeric, 0), 2);
  _desc numeric(10,2) := 0; _total numeric(10,2);
  _p public.promociones; _cat text; _motivo text; _periodo text; _uso uuid;
  _tr uuid; _res jsonb;
BEGIN
  IF _uid IS NULL OR NOT public.is_active_staff(_uid) THEN RAISE EXCEPTION 'No autorizado' USING ERRCODE = '42501'; END IF;
  PERFORM set_config('app.v4_rpc', 'on', true);
  IF p_clave IS NULL OR jsonb_typeof(_items) <> 'array' OR jsonb_array_length(_items) = 0 THEN
    RAISE EXCEPTION 'Debes incluir al menos un disfraz' USING ERRCODE = '22023'; END IF;
  IF _orig < 0 OR _acuenta < 0 THEN RAISE EXCEPTION 'Importes inválidos' USING ERRCODE = '22023'; END IF;

  -- Idempotencia: reintentos con la misma clave devuelven el mismo contrato sin crear nada.
  PERFORM pg_advisory_xact_lock(hashtextextended('contrato:' || p_clave::text, 0));
  SELECT resultado INTO _prev FROM public.contrato_creaciones WHERE clave = p_clave;
  IF _prev IS NOT NULL THEN PERFORM set_config('app.v4_rpc', 'off', true); RETURN _prev || jsonb_build_object('repetido', true); END IF;

  -- Cliente activo y bloqueado frente a un borrado concurrente hasta el COMMIT.
  PERFORM 1 FROM public.clientes WHERE id = (p_payload->>'cliente_id')::uuid AND activo FOR SHARE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Cliente inexistente o archivado' USING ERRCODE = '22023'; END IF;

  IF p_promocion IS NOT NULL THEN
    SELECT * INTO _p FROM public.promociones WHERE id = (p_promocion->>'id')::uuid FOR SHARE;
    IF NOT FOUND OR _p.version <> (p_promocion->>'version')::int THEN
      RAISE EXCEPTION 'PROMOCION_CAMBIO' USING ERRCODE = 'P0001', DETAIL = 'version'; END IF;
    _periodo := CASE WHEN _p.periodo_limite = 'anio' THEN to_char(_hoy, 'YYYY') ELSE 'vigencia' END;
    -- Serializa a los operadores que intentan el mismo beneficio del mismo cliente y periodo.
    PERFORM pg_advisory_xact_lock(hashtextextended('promo:' || _p.id || ':' || (p_payload->>'cliente_id') || ':' || _periodo, 0));
    SELECT categoria INTO _cat FROM public._clasificacion_comercial_base(_hoy, ARRAY[(p_payload->>'cliente_id')::uuid]);
    _motivo := public._promocion_motivo(_p, (p_payload->>'cliente_id')::uuid, _hoy, _cat);
    IF _motivo IS NOT NULL THEN RAISE EXCEPTION 'PROMOCION_NO_ELEGIBLE' USING ERRCODE = 'P0001', DETAIL = _motivo; END IF;
    _desc := least(_orig, round(CASE WHEN _p.descuento_tipo = 'porcentaje' THEN _orig * _p.descuento_valor / 100 ELSE _p.descuento_valor END, 2));
    IF _orig <> round((p_promocion->>'importe_original')::numeric, 2) OR _desc <> round((p_promocion->>'descuento')::numeric, 2) THEN
      RAISE EXCEPTION 'PROMOCION_CAMBIO' USING ERRCODE = 'P0001', DETAIL = 'importes'; END IF;
  END IF;
  _total := _orig - _desc;
  IF _acuenta > _total THEN RAISE EXCEPTION 'A cuenta no puede ser mayor al total' USING ERRCODE = '22023'; END IF;

  FOR _it IN SELECT * FROM jsonb_array_elements(_items) LOOP
    _i := _i + 1;
    INSERT INTO public.alquileres (
      numero_contrato, disfraz_id, almacen_origen_id, requiere_traslado, estado, user_id,
      cliente_id, almacen_destino_id, fecha_salida, fecha_recoge, fecha_devuelve, total, a_cuenta, importe_original, descuento,
      garantia, garantia_tipo, garantia_doc, garantia_titular_nombre, garantia_titular_relacion,
      garantia_titular_doc_tipo, garantia_titular_doc_numero, medio_pago, sede_recojo, detalles, notas, kommo_lead_id)
    VALUES (
      coalesce(_num, lpad(nextval('public.contrato_seq')::text, 6, '0')), (_it->>'disfraz_id')::uuid, (_it->>'almacen_origen_id')::uuid,
      coalesce((_it->>'requiere_traslado')::boolean, false),
      (CASE WHEN coalesce((_it->>'requiere_traslado')::boolean, false) THEN 'reservado' ELSE 'activo' END)::public.alquiler_estado, _uid,
      (p_payload->>'cliente_id')::uuid, (p_payload->>'almacen_destino_id')::uuid, now(),
      (p_payload->>'fecha_recoge')::timestamptz, (p_payload->>'fecha_devuelve')::timestamptz,
      CASE WHEN p_payload->>'total' IS NULL THEN NULL ELSE _total END,
      CASE WHEN _acuenta > 0 THEN _acuenta END,
      CASE WHEN p_promocion IS NOT NULL THEN _orig END, CASE WHEN p_promocion IS NOT NULL THEN _desc END,
      (p_payload->>'garantia')::numeric, p_payload->>'garantia_tipo', p_payload->>'garantia_doc', p_payload->>'garantia_titular_nombre',
      p_payload->>'garantia_titular_relacion', p_payload->>'garantia_titular_doc_tipo', p_payload->>'garantia_titular_doc_numero',
      p_payload->>'medio_pago', p_payload->>'sede_recojo', p_payload->>'detalles', p_payload->>'notas', (p_payload->>'kommo_lead_id')::bigint)
    RETURNING id, numero_contrato INTO _row_id, _num;
    _ids := _ids || _row_id;

    IF coalesce((_it->>'requiere_traslado')::boolean, false) AND _it ? 'traslado' AND p_payload->>'almacen_destino_id' IS NOT NULL THEN
      INSERT INTO public.traslados (disfraz_id, alquiler_id, almacen_origen_id, almacen_destino_id, fecha_limite, prioridad, motivo, solicitado_por)
      VALUES ((_it->>'disfraz_id')::uuid, _row_id, (_it->>'almacen_origen_id')::uuid, (p_payload->>'almacen_destino_id')::uuid,
        (_it->'traslado'->>'fecha_limite')::timestamptz, coalesce(_it->'traslado'->>'prioridad', 'alta')::public.orden_prioridad,
        coalesce(_it->'traslado'->>'motivo', 'Contrato ' || _num), _uid)
      RETURNING id INTO _tr;
      UPDATE public.alquileres SET traslado_id = _tr WHERE id = _row_id;
    ELSE
      INSERT INTO public.movimientos (disfraz_id, tipo, motivo, user_id)
      VALUES ((_it->>'disfraz_id')::uuid, 'salida', 'Contrato N° ' || _num, _uid);
    END IF;
  END LOOP;

  IF _acuenta > 0 THEN
    INSERT INTO public.alquiler_pagos (numero_contrato, monto, medio_pago, nota, registrado_por)
    VALUES (_num, _acuenta, p_payload->>'medio_pago', 'PAGO INICIAL AL GENERAR EL CONTRATO', _uid);
  END IF;

  IF p_promocion IS NOT NULL THEN
    INSERT INTO public.promocion_usos (cliente_id, promocion_id, promocion_version, condiciones, numero_contrato, periodo, importe_original, descuento, estado, aplicado_por)
    VALUES ((p_payload->>'cliente_id')::uuid, _p.id, _p.version, to_jsonb(_p), _num, _periodo, _orig, _desc, 'aplicado', _uid)
    RETURNING id INTO _uso;
    UPDATE public.alquileres SET promocion_uso_id = _uso WHERE id = ANY(_ids);
  END IF;

  _res := jsonb_build_object('numero_contrato', _num, 'ids', to_jsonb(_ids), 'importe_original', _orig, 'descuento', _desc, 'total', _total, 'promocion_uso_id', _uso);
  INSERT INTO public.contrato_creaciones (clave, numero_contrato, creado_por, resultado) VALUES (p_clave, _num, _uid, _res);
  PERFORM set_config('app.v4_rpc', 'off', true);  -- la excepción de protección dura solo esta llamada
  RETURN _res;
END $$;
REVOKE ALL ON FUNCTION public.crear_contrato_transaccional(uuid, jsonb, jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.crear_contrato_transaccional(uuid, jsonb, jsonb) TO authenticated;

-- 5) Anulación: el beneficio se retiene (no se libera sin política aprobada).
CREATE OR REPLACE FUNCTION public.fn_promocion_uso_anulacion() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NEW.estado = 'anulado' AND OLD.estado IS DISTINCT FROM 'anulado' AND NEW.promocion_uso_id IS NOT NULL
     AND NOT EXISTS (SELECT 1 FROM public.alquileres a WHERE a.numero_contrato = NEW.numero_contrato AND a.estado <> 'anulado' AND a.id <> NEW.id) THEN
    UPDATE public.promocion_usos SET estado = 'anulado_retenido', estado_at = now(), estado_por = auth.uid(), estado_motivo = 'CONTRATO ANULADO'
     WHERE id = NEW.promocion_uso_id AND estado = 'aplicado';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER trg_promocion_uso_anulacion AFTER UPDATE OF estado ON public.alquileres FOR EACH ROW EXECUTE FUNCTION public.fn_promocion_uso_anulacion();

-- 6) Borrado definitivo: ninguna fila de un contrato con beneficio puede borrarse.
CREATE OR REPLACE FUNCTION public.fn_bloquear_borrado_con_beneficio() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF EXISTS (SELECT 1 FROM public.promocion_usos u WHERE u.numero_contrato = OLD.numero_contrato) THEN
    RAISE EXCEPTION 'El contrato % tiene un beneficio comercial registrado y no puede eliminarse', OLD.numero_contrato USING ERRCODE = '23503';
  END IF;
  RETURN OLD;
END $$;
CREATE TRIGGER trg_bloquear_borrado_beneficio BEFORE DELETE ON public.alquileres FOR EACH ROW EXECUTE FUNCTION public.fn_bloquear_borrado_con_beneficio();
CREATE TRIGGER trg_bloquear_borrado_beneficio BEFORE DELETE ON public.alquiler_pagos FOR EACH ROW EXECUTE FUNCTION public.fn_bloquear_borrado_con_beneficio();
CREATE TRIGGER trg_bloquear_borrado_beneficio BEFORE DELETE ON public.kommo_envios FOR EACH ROW EXECUTE FUNCTION public.fn_bloquear_borrado_con_beneficio();
CREATE TRIGGER trg_bloquear_borrado_beneficio BEFORE DELETE ON public.contrato_correcciones FOR EACH ROW EXECUTE FUNCTION public.fn_bloquear_borrado_con_beneficio();
