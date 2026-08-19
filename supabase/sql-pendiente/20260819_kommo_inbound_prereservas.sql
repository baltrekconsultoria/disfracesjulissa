-- Fase 2 Kommo (INERTE — NO EJECUTADA).
-- Tablas aisladas para el flujo inbound Kommo -> Supabase.
-- No modifica tablas existentes, no crea triggers sobre tablas actuales,
-- y no toca datos productivos. Aplicar más adelante con la herramienta de migraciones.

CREATE TABLE public.kommo_eventos_inbound (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  dedupe_key text NOT NULL UNIQUE,
  kommo_lead_id bigint NOT NULL,
  pipeline_id bigint,
  status_id bigint,
  old_status_id bigint,
  account_id bigint,
  last_modified bigint,
  estado text NOT NULL DEFAULT 'pendiente'
    CHECK (estado IN ('pendiente','procesando','procesado','ignorado','error')),
  intentos integer NOT NULL DEFAULT 0,
  payload jsonb NOT NULL DEFAULT '{}'::jsonb,
  ultimo_error text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  procesado_at timestamptz
);

CREATE INDEX idx_kommo_eventos_inbound_estado_created
  ON public.kommo_eventos_inbound (estado, created_at);

GRANT ALL ON public.kommo_eventos_inbound TO service_role;

ALTER TABLE public.kommo_eventos_inbound ENABLE ROW LEVEL SECURITY;

CREATE POLICY "service_role gestiona eventos inbound"
  ON public.kommo_eventos_inbound FOR ALL TO service_role
  USING (true) WITH CHECK (true);

CREATE TRIGGER trg_kommo_eventos_inbound_updated_at
  BEFORE UPDATE ON public.kommo_eventos_inbound
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();


CREATE TABLE public.kommo_prereservas (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  kommo_lead_id bigint NOT NULL UNIQUE,
  kommo_contact_id bigint,
  pipeline_id bigint,
  status_id bigint,
  nombre text,
  dni text,
  telefono text,
  direccion text,
  fecha_recoge timestamptz,
  fecha_devuelve timestamptz,
  sku_texto text,
  total numeric,
  a_cuenta numeric,
  medio_pago text,
  estado text NOT NULL DEFAULT 'pendiente'
    CHECK (estado IN ('pendiente','completa','requiere_revision','convertida','error')),
  faltantes text[] NOT NULL DEFAULT '{}',
  payload jsonb NOT NULL DEFAULT '{}'::jsonb,
  ultimo_error text,
  alquiler_numero_contrato text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX idx_kommo_prereservas_estado_created
  ON public.kommo_prereservas (estado, created_at);

GRANT ALL ON public.kommo_prereservas TO service_role;

ALTER TABLE public.kommo_prereservas ENABLE ROW LEVEL SECURITY;

CREATE POLICY "service_role gestiona prereservas"
  ON public.kommo_prereservas FOR ALL TO service_role
  USING (true) WITH CHECK (true);

CREATE TRIGGER trg_kommo_prereservas_updated_at
  BEFORE UPDATE ON public.kommo_prereservas
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

-- ============================================================
-- FASE 3 (PENDIENTE, NO EJECUTADA)
-- Conversión atómica de una prereserva Kommo en reserva real.
-- ============================================================

CREATE OR REPLACE FUNCTION public.convert_kommo_prereserva(
  p_prereserva_id uuid,
  p_user_id uuid
)
RETURNS TABLE (
  numero_contrato text,
  cliente_id uuid,
  cantidad_disfraces integer,
  kommo_lead_id bigint
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_pre        public.kommo_prereservas%ROWTYPE;
  v_skus       text[];
  v_faltan     text[];
  v_cliente_id uuid;
  v_numero     text;
  v_disfraz_id uuid;
  v_sku        text;
  v_count      integer := 0;
  v_digits     text;
  v_mobile     text;
  v_variantes  text[];
BEGIN
  IF p_user_id IS NULL THEN
    RAISE EXCEPTION 'Se requiere el usuario operador para crear la reserva.';
  END IF;

  SELECT * INTO v_pre
  FROM public.kommo_prereservas
  WHERE id = p_prereserva_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Prereserva no encontrada.';
  END IF;

  -- Idempotencia: ya convertida
  IF v_pre.estado = 'convertida' AND v_pre.alquiler_numero_contrato IS NOT NULL THEN
    RETURN QUERY
      SELECT v_pre.alquiler_numero_contrato,
             a.cliente_id,
             COUNT(*)::integer,
             v_pre.kommo_lead_id
      FROM public.alquileres a
      WHERE a.numero_contrato = v_pre.alquiler_numero_contrato
      GROUP BY a.cliente_id;
    RETURN;
  END IF;

  IF v_pre.estado NOT IN ('completa','requiere_revision') THEN
    RAISE EXCEPTION 'La prereserva está en estado % y no puede convertirse.', v_pre.estado;
  END IF;

  IF array_length(v_pre.faltantes, 1) IS NOT NULL AND array_length(v_pre.faltantes, 1) > 0 THEN
    RAISE EXCEPTION 'La prereserva tiene datos faltantes: %', array_to_string(v_pre.faltantes, ', ');
  END IF;

  IF v_pre.kommo_lead_id IS NULL
     OR COALESCE(TRIM(v_pre.nombre), '') = ''
     OR COALESCE(TRIM(v_pre.dni), '') = ''
     OR COALESCE(TRIM(v_pre.telefono), '') = ''
     OR COALESCE(TRIM(v_pre.direccion), '') = ''
     OR v_pre.fecha_recoge IS NULL
     OR v_pre.fecha_devuelve IS NULL
     OR COALESCE(TRIM(v_pre.sku_texto), '') = '' THEN
    RAISE EXCEPTION 'Faltan datos obligatorios (nombre, DNI, teléfono, dirección, fechas, SKU o lead).';
  END IF;

  IF v_pre.fecha_devuelve <= v_pre.fecha_recoge THEN
    RAISE EXCEPTION 'La fecha de devolución debe ser posterior a la fecha de recojo.';
  END IF;

  -- SKUs: split por , ; salto de línea o |
  SELECT array_agg(DISTINCT s ORDER BY s) INTO v_skus
  FROM (
    SELECT UPPER(TRIM(x)) AS s
    FROM regexp_split_to_table(v_pre.sku_texto, '[,;|\r\n]+') AS x
    WHERE TRIM(x) <> ''
  ) t;

  IF v_skus IS NULL OR array_length(v_skus, 1) = 0 THEN
    RAISE EXCEPTION 'No se pudo interpretar ningún SKU en la prereserva.';
  END IF;

  -- Validar existencia exacta y activa de cada SKU
  SELECT array_agg(s) INTO v_faltan
  FROM unnest(v_skus) AS s
  WHERE (
    SELECT COUNT(*) FROM public.disfraces d
    WHERE UPPER(d.sku) = s AND d.activo = true
  ) <> 1;

  IF v_faltan IS NOT NULL AND array_length(v_faltan, 1) > 0 THEN
    RAISE EXCEPTION 'SKUs no encontrados o inactivos: %', array_to_string(v_faltan, ', ');
  END IF;

  -- Resolver cliente: contacto Kommo -> DNI -> teléfono
  -- Variantes de teléfono sin duplicar prefijos (evita 5151...)
  v_digits := regexp_replace(v_pre.telefono, '\D', '', 'g');

  IF length(v_digits) = 11 AND left(v_digits, 2) = '51' THEN
    v_mobile := substring(v_digits from 3);
  ELSE
    v_mobile := v_digits;
  END IF;

  IF length(v_mobile) = 9 AND left(v_mobile, 1) = '9' THEN
    v_variantes := ARRAY[v_mobile, '51' || v_mobile, '+51' || v_mobile, v_pre.telefono];
  ELSIF v_digits <> '' THEN
    v_variantes := ARRAY[v_digits, v_pre.telefono];
  ELSE
    v_variantes := ARRAY[v_pre.telefono];
  END IF;

  IF v_pre.kommo_contact_id IS NOT NULL THEN
    SELECT c.id INTO v_cliente_id
    FROM public.clientes c
    WHERE c.kommo_contact_id = v_pre.kommo_contact_id AND c.activo = true
    ORDER BY c.created_at LIMIT 1;
  END IF;

  IF v_cliente_id IS NULL THEN
    SELECT c.id INTO v_cliente_id
    FROM public.clientes c
    WHERE c.activo = true AND TRIM(c.dni) = TRIM(v_pre.dni)
    ORDER BY c.created_at LIMIT 1;
  END IF;

  IF v_cliente_id IS NULL THEN
    SELECT c.id INTO v_cliente_id
    FROM public.clientes c
    WHERE c.activo = true AND c.telefono = ANY(v_variantes)
    ORDER BY c.created_at LIMIT 1;
  END IF;

  IF v_cliente_id IS NULL THEN
    INSERT INTO public.clientes (nombre, dni, telefono, direccion, activo, kommo_contact_id, kommo_lead_id)
    VALUES (
      UPPER(TRIM(v_pre.nombre)),
      TRIM(v_pre.dni),
      TRIM(v_pre.telefono),
      UPPER(TRIM(v_pre.direccion)),
      true,
      v_pre.kommo_contact_id,
      v_pre.kommo_lead_id
    )
    RETURNING id INTO v_cliente_id;
  ELSE
    UPDATE public.clientes c
    SET nombre = UPPER(TRIM(v_pre.nombre)),
        dni = TRIM(v_pre.dni),
        telefono = TRIM(v_pre.telefono),
        direccion = UPPER(TRIM(v_pre.direccion)),
        kommo_contact_id = COALESCE(v_pre.kommo_contact_id, c.kommo_contact_id),
        kommo_lead_id = COALESCE(v_pre.kommo_lead_id, c.kommo_lead_id)
    WHERE c.id = v_cliente_id;
  END IF;

  -- Insertar alquileres (uno por disfraz), compartiendo numero_contrato
  FOREACH v_sku IN ARRAY v_skus LOOP
    SELECT d.id INTO v_disfraz_id
    FROM public.disfraces d
    WHERE UPPER(d.sku) = v_sku AND d.activo = true;

    IF v_numero IS NULL THEN
      INSERT INTO public.alquileres (
        disfraz_id, cliente_id, fecha_salida, fecha_recoge, fecha_devuelve,
        estado, requiere_traslado, total, a_cuenta, medio_pago,
        user_id, kommo_lead_id, notas
      ) VALUES (
        v_disfraz_id, v_cliente_id, v_pre.fecha_recoge, v_pre.fecha_recoge, v_pre.fecha_devuelve,
        'reservado', false, v_pre.total, v_pre.a_cuenta, v_pre.medio_pago,
        p_user_id, v_pre.kommo_lead_id,
        'Origen: KOMMO · Lead ' || v_pre.kommo_lead_id
      )
      RETURNING alquileres.numero_contrato INTO v_numero;
    ELSE
      INSERT INTO public.alquileres (
        disfraz_id, cliente_id, fecha_salida, fecha_recoge, fecha_devuelve,
        estado, requiere_traslado, total, a_cuenta, medio_pago,
        user_id, kommo_lead_id, notas, numero_contrato
      ) VALUES (
        v_disfraz_id, v_cliente_id, v_pre.fecha_recoge, v_pre.fecha_recoge, v_pre.fecha_devuelve,
        'reservado', false, NULL, NULL, v_pre.medio_pago,
        p_user_id, v_pre.kommo_lead_id,
        'Origen: KOMMO · Lead ' || v_pre.kommo_lead_id,
        v_numero
      );
    END IF;

    v_count := v_count + 1;
  END LOOP;

  UPDATE public.kommo_prereservas
  SET estado = 'convertida',
      alquiler_numero_contrato = v_numero,
      ultimo_error = NULL
  WHERE id = p_prereserva_id;

  RETURN QUERY SELECT v_numero, v_cliente_id, v_count, v_pre.kommo_lead_id;
END;
$$;

REVOKE ALL ON FUNCTION public.convert_kommo_prereserva(uuid, uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.convert_kommo_prereserva(uuid, uuid) TO service_role;
