-- =============================================================================
-- F2.1 — FOUNDATION INBOUND / PRERESERVAS KOMMO
-- Migración NUEVA y corregida. Sustituye conceptualmente a
-- supabase/sql-pendiente/20260819_kommo_inbound_prereservas.sql, que se conserva
-- únicamente como evidencia histórica y NO debe aplicarse.
--
-- ESTADO: NO APLICADA. No toca ninguna tabla existente, no crea triggers sobre
-- tablas productivas, no modifica datos y no crea índices UNIQUE sobre clientes.
-- =============================================================================

-- =============================================================================
-- 1. EVENTOS INBOUND (cola de webhooks de Kommo)
-- =============================================================================
CREATE TABLE public.kommo_eventos_inbound (
  id                 uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  dedupe_key         text NOT NULL UNIQUE,
  kommo_lead_id      bigint NOT NULL,
  pipeline_id        bigint,
  status_id          bigint,
  old_status_id      bigint,
  account_id         bigint,
  last_modified      bigint,
  estado             text NOT NULL DEFAULT 'pendiente'
                       CHECK (estado IN ('pendiente','procesando','procesado','ignorado','error')),
  motivo_ignorado    text,
  intentos           integer NOT NULL DEFAULT 0,
  reintentable       boolean NOT NULL DEFAULT true,
  proximo_intento_at timestamptz,
  ultimo_intento_at  timestamptz,
  payload            jsonb NOT NULL DEFAULT '{}'::jsonb,
  ultimo_error       text,
  created_at         timestamptz NOT NULL DEFAULT now(),
  updated_at         timestamptz NOT NULL DEFAULT now(),
  procesado_at       timestamptz
);

COMMENT ON TABLE  public.kommo_eventos_inbound IS 'Cola de eventos de cambio de etapa recibidos desde Kommo. Payload sanitizado: solo identificadores, nunca datos personales.';
COMMENT ON COLUMN public.kommo_eventos_inbound.dedupe_key IS 'account:lead:status:last_modified — evita reprocesar el mismo webhook (replay).';
COMMENT ON COLUMN public.kommo_eventos_inbound.motivo_ignorado IS 'Motivo sanitizado del descarte: pipeline_distinto, stage_distinto, evento_fuera_de_orden, last_modified_ausente.';
COMMENT ON COLUMN public.kommo_eventos_inbound.reintentable IS 'false = agotado o descartado definitivamente; el procesador no lo vuelve a tomar.';

CREATE INDEX idx_kommo_eventos_inbound_estado_created
  ON public.kommo_eventos_inbound (estado, created_at);
CREATE INDEX idx_kommo_eventos_inbound_lead
  ON public.kommo_eventos_inbound (kommo_lead_id, created_at DESC);
-- Elegibilidad de retry (mismo patrón que kommo_envios).
CREATE INDEX idx_kommo_eventos_inbound_elegibles
  ON public.kommo_eventos_inbound (proximo_intento_at)
  WHERE estado IN ('pendiente','error') AND reintentable = true;
-- Rescate de "procesando" colgados.
CREATE INDEX idx_kommo_eventos_inbound_procesando
  ON public.kommo_eventos_inbound (ultimo_intento_at)
  WHERE estado = 'procesando';

GRANT SELECT ON public.kommo_eventos_inbound TO authenticated;
GRANT ALL    ON public.kommo_eventos_inbound TO service_role;

ALTER TABLE public.kommo_eventos_inbound ENABLE ROW LEVEL SECURITY;

CREATE POLICY "kommo_eventos_inbound_select_staff"
  ON public.kommo_eventos_inbound FOR SELECT TO authenticated
  USING (
    has_role(auth.uid(), 'admin'::app_role)
    OR has_permission(auth.uid(), 'alquileres', 'read')
    OR has_permission(auth.uid(), 'alquileres', 'write')
  );

-- INSERT/UPDATE/DELETE: sin policy para authenticated => denegado.
-- El backend opera siempre con service_role (bypass de RLS).

CREATE TRIGGER trg_kommo_eventos_inbound_updated_at
  BEFORE UPDATE ON public.kommo_eventos_inbound
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();


-- =============================================================================
-- 2. PRERESERVAS
-- =============================================================================
CREATE TABLE public.kommo_prereservas (
  id                       uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  kommo_lead_id            bigint NOT NULL UNIQUE,
  kommo_contact_id         bigint,
  pipeline_id              bigint,
  status_id                bigint,
  kommo_last_modified      bigint,
  nombre                   text,
  dni                      text,
  telefono                 text,
  direccion                text,
  fecha_recoge             timestamptz,
  fecha_devuelve           timestamptz,
  sku_texto                text,
  texto_disfraz_solicitado text,
  total                    numeric,
  a_cuenta                 numeric,
  medio_pago               text,
  canal_origen             text,
  cliente_id               uuid REFERENCES public.clientes(id),
  cliente_match_origen     text
                             CHECK (cliente_match_origen IS NULL OR cliente_match_origen IN
                               ('CONTACTO','DNI','TELEFONO','NUEVO','MANUAL')),
  estado                   text NOT NULL DEFAULT 'pendiente'
                             CHECK (estado IN ('pendiente','completa','requiere_revision','convertida','error')),
  faltantes                text[] NOT NULL DEFAULT '{}',
  payload                  jsonb NOT NULL DEFAULT '{}'::jsonb,
  ultimo_error             text,
  alquiler_numero_contrato text,
  revisado_por             uuid REFERENCES auth.users(id),
  revisado_at              timestamptz,
  created_at               timestamptz NOT NULL DEFAULT now(),
  updated_at               timestamptz NOT NULL DEFAULT now()
);

COMMENT ON TABLE  public.kommo_prereservas IS 'Borrador de reserva construido desde un lead de Kommo. Requiere revisión humana antes de convertirse en alquiler.';
COMMENT ON COLUMN public.kommo_prereservas.kommo_last_modified IS 'last_modified del último evento aplicado. Guard contra webhooks fuera de orden.';
COMMENT ON COLUMN public.kommo_prereservas.texto_disfraz_solicitado IS 'Texto libre del disfraz pedido cuando no resuelve a SKU exacto. Sin matching difuso en F2.1.';
COMMENT ON COLUMN public.kommo_prereservas.canal_origen IS 'Canal de origen en texto libre (WHATSAPP, INSTAGRAM, FACEBOOK, ...). Sin enum rígido a propósito.';
COMMENT ON COLUMN public.kommo_prereservas.cliente_match_origen IS 'Mecanismo con el que se resolvió el cliente: CONTACTO | DNI | TELEFONO | NUEVO | MANUAL.';

CREATE INDEX idx_kommo_prereservas_estado_created
  ON public.kommo_prereservas (estado, created_at);
CREATE INDEX idx_kommo_prereservas_cliente
  ON public.kommo_prereservas (cliente_id);

GRANT SELECT, UPDATE ON public.kommo_prereservas TO authenticated;
GRANT ALL             ON public.kommo_prereservas TO service_role;

ALTER TABLE public.kommo_prereservas ENABLE ROW LEVEL SECURITY;

CREATE POLICY "kommo_prereservas_select_staff"
  ON public.kommo_prereservas FOR SELECT TO authenticated
  USING (
    has_role(auth.uid(), 'admin'::app_role)
    OR has_permission(auth.uid(), 'alquileres', 'read')
    OR has_permission(auth.uid(), 'alquileres', 'write')
  );

CREATE POLICY "kommo_prereservas_update_staff"
  ON public.kommo_prereservas FOR UPDATE TO authenticated
  USING (
    has_role(auth.uid(), 'admin'::app_role)
    OR has_permission(auth.uid(), 'alquileres', 'write')
  )
  WITH CHECK (
    has_role(auth.uid(), 'admin'::app_role)
    OR has_permission(auth.uid(), 'alquileres', 'write')
  );

-- INSERT: solo backend (service_role). DELETE: denegado para todos los usuarios.

CREATE TRIGGER trg_kommo_prereservas_updated_at
  BEFORE UPDATE ON public.kommo_prereservas
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();


-- =============================================================================
-- 3. RESCATE DE EVENTOS COLGADOS
-- Devuelve a la cola los eventos que quedaron en "procesando" más de N minutos.
-- No hay cron en F2.1: se invoca explícitamente desde el procesador.
-- =============================================================================
CREATE OR REPLACE FUNCTION public.rescatar_eventos_inbound_colgados(
  p_minutos integer DEFAULT 15
)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE v_count integer;
BEGIN
  UPDATE public.kommo_eventos_inbound
  SET estado = CASE WHEN intentos >= 5 THEN 'error' ELSE 'pendiente' END,
      reintentable = (intentos < 5),
      ultimo_error = 'Rescatado: quedó en procesando más de ' || p_minutos || ' minutos.'
  WHERE estado = 'procesando'
    AND COALESCE(ultimo_intento_at, created_at) < now() - make_interval(mins => p_minutos);
  GET DIAGNOSTICS v_count = ROW_COUNT;
  RETURN v_count;
END;
$$;

REVOKE ALL ON FUNCTION public.rescatar_eventos_inbound_colgados(integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.rescatar_eventos_inbound_colgados(integer) TO service_role;


-- =============================================================================
-- 4. CONVERSIÓN ATÓMICA PRERESERVA -> ALQUILER
-- Correcciones F2.1 frente al SQL de 2026-08-19:
--   * advisory transaction lock de 64 bits por documento normalizado;
--   * re-búsqueda del cliente después del lock;
--   * merge conservador (nunca sobrescribe datos existentes no vacíos);
--   * fecha_salida = fecha_recoge (nunca el default now());
--   * total / a_cuenta / medio_pago repetidos en TODAS las filas del contrato;
--   * persistencia de cliente_id y cliente_match_origen en la prereserva.
-- =============================================================================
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
  v_origen     text;
  v_numero     text;
  v_disfraz_id uuid;
  v_sku        text;
  v_count      integer := 0;
  v_digits     text;
  v_mobile     text;
  v_variantes  text[];
  v_dni        text;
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

  -- Idempotencia: ya convertida.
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

  IF v_pre.estado NOT IN ('completa','requiere_revision','error') THEN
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
     OR COALESCE(TRIM(v_pre.sku_texto), '') = '' THEN
    RAISE EXCEPTION 'Faltan datos obligatorios (nombre, DNI, teléfono, dirección, SKU o lead).';
  END IF;

  -- Fechas: sin fecha_recoge no se convierte (fecha_salida no puede caer en now()).
  IF v_pre.fecha_recoge IS NULL THEN
    RAISE EXCEPTION 'Falta la fecha de recojo: la prereserva requiere revisión antes de convertirse.';
  END IF;
  IF v_pre.fecha_devuelve IS NULL THEN
    RAISE EXCEPTION 'Falta la fecha de devolución: la prereserva requiere revisión antes de convertirse.';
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

  -- Cada SKU debe resolver a EXACTAMENTE un disfraz activo (ni ausente ni ambiguo).
  SELECT array_agg(s) INTO v_faltan
  FROM unnest(v_skus) AS s
  WHERE (
    SELECT COUNT(*) FROM public.disfraces d
    WHERE UPPER(d.sku) = s AND d.activo = true
  ) <> 1;

  IF v_faltan IS NOT NULL AND array_length(v_faltan, 1) > 0 THEN
    RAISE EXCEPTION 'SKUs no encontrados, inactivos o ambiguos: %', array_to_string(v_faltan, ', ');
  END IF;

  -- ---------------------------------------------------------------------------
  -- Resolución de cliente
  -- ---------------------------------------------------------------------------
  v_dni    := TRIM(v_pre.dni);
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

  -- Lock de 64 bits por documento normalizado: serializa altas concurrentes con el
  -- mismo DNI. Necesario porque SELECT FOR UPDATE no protege una fila inexistente y
  -- todavía no existe índice UNIQUE sobre clientes.dni (hay duplicados históricos).
  PERFORM pg_advisory_xact_lock(hashtextextended('cliente_dni:' || UPPER(v_dni), 0));

  -- Búsqueda (siempre DESPUÉS del lock).
  IF v_pre.kommo_contact_id IS NOT NULL THEN
    SELECT c.id INTO v_cliente_id
    FROM public.clientes c
    WHERE c.kommo_contact_id = v_pre.kommo_contact_id AND c.activo = true
    ORDER BY c.created_at LIMIT 1;
    IF v_cliente_id IS NOT NULL THEN v_origen := 'CONTACTO'; END IF;
  END IF;

  IF v_cliente_id IS NULL THEN
    SELECT c.id INTO v_cliente_id
    FROM public.clientes c
    WHERE c.activo = true AND TRIM(c.dni) = v_dni
    ORDER BY c.created_at LIMIT 1;
    IF v_cliente_id IS NOT NULL THEN v_origen := 'DNI'; END IF;
  END IF;

  IF v_cliente_id IS NULL THEN
    SELECT c.id INTO v_cliente_id
    FROM public.clientes c
    WHERE c.activo = true AND c.telefono = ANY(v_variantes)
    ORDER BY c.created_at LIMIT 1;
    IF v_cliente_id IS NOT NULL THEN v_origen := 'TELEFONO'; END IF;
  END IF;

  IF v_cliente_id IS NULL THEN
    INSERT INTO public.clientes (nombre, dni, telefono, direccion, activo, kommo_contact_id, kommo_lead_id)
    VALUES (
      UPPER(TRIM(v_pre.nombre)),
      v_dni,
      TRIM(v_pre.telefono),
      UPPER(TRIM(v_pre.direccion)),
      true,
      v_pre.kommo_contact_id,
      v_pre.kommo_lead_id
    )
    RETURNING id INTO v_cliente_id;
    v_origen := 'NUEVO';
  ELSE
    -- Merge CONSERVADOR: solo se completan campos vacíos/nulos del cliente existente.
    -- Nunca se pisa un dato bueno con información pobre del bot.
    UPDATE public.clientes c
    SET nombre           = CASE WHEN COALESCE(TRIM(c.nombre), '') = ''    THEN UPPER(TRIM(v_pre.nombre))    ELSE c.nombre END,
        dni              = CASE WHEN COALESCE(TRIM(c.dni), '') = ''       THEN v_dni                        ELSE c.dni END,
        telefono         = CASE WHEN COALESCE(TRIM(c.telefono), '') = ''  THEN TRIM(v_pre.telefono)         ELSE c.telefono END,
        direccion        = CASE WHEN COALESCE(TRIM(c.direccion), '') = '' THEN UPPER(TRIM(v_pre.direccion)) ELSE c.direccion END,
        kommo_contact_id = COALESCE(c.kommo_contact_id, v_pre.kommo_contact_id),
        kommo_lead_id    = COALESCE(c.kommo_lead_id, v_pre.kommo_lead_id)
    WHERE c.id = v_cliente_id;
  END IF;

  -- ---------------------------------------------------------------------------
  -- Alquileres: una fila por disfraz, mismo numero_contrato.
  -- total / a_cuenta / medio_pago se repiten en TODAS las filas (patrón Fase 1).
  -- La disponibilidad la valida fn_validate_alquiler_disponible: si una unidad no
  -- está disponible o requiere traslado incompatible, la excepción revierte TODO.
  -- ---------------------------------------------------------------------------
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
        'reservado', false, v_pre.total, v_pre.a_cuenta, v_pre.medio_pago,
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
      cliente_id = v_cliente_id,
      cliente_match_origen = v_origen,
      revisado_por = p_user_id,
      revisado_at = now(),
      ultimo_error = NULL
  WHERE id = p_prereserva_id;

  RETURN QUERY SELECT v_numero, v_cliente_id, v_count, v_pre.kommo_lead_id;
END;
$$;

REVOKE ALL ON FUNCTION public.convert_kommo_prereserva(uuid, uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.convert_kommo_prereserva(uuid, uuid) FROM authenticated;
GRANT EXECUTE ON FUNCTION public.convert_kommo_prereserva(uuid, uuid) TO service_role;
