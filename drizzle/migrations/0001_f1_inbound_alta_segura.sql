-- Alta/relectura atómica de cliente para el inbound Kommo (Fase 1, 2026-10-19).
-- Lock por kommo_contact_id (+ documento si viene) y relectura antes de insertar:
-- dos procesos con el mismo contacto crean como máximo 1 cliente.
-- Nunca sobrescribe un cliente existente ni escribe clientes.kommo_lead_id.
CREATE OR REPLACE FUNCTION public.kommo_alta_cliente_inbound(
  p_contact_id bigint,
  p_nombre text,
  p_dni text,
  p_telefono text,
  p_direccion text
) RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  v_nombre text := UPPER(TRIM(COALESCE(p_nombre, '')));
  v_dni    text := NULLIF(UPPER(regexp_replace(COALESCE(p_dni, ''), '\s+', '', 'g')), '');
  v_tel    text := NULLIF(TRIM(COALESCE(p_telefono, '')), '');
  v_dir    text := NULLIF(UPPER(TRIM(COALESCE(p_direccion, ''))), '');
  v_digits text;
  v_mobile text;
  v_var    text[];
  v_ids    uuid[];
  v_id     uuid;
BEGIN
  IF p_contact_id IS NULL OR p_contact_id <= 0 THEN
    RAISE EXCEPTION 'Se requiere kommo_contact_id para el alta automática.';
  END IF;
  IF v_nombre = '' THEN
    RAISE EXCEPTION 'Se requiere un nombre de contacto para el alta automática.';
  END IF;

  PERFORM pg_advisory_xact_lock(hashtextextended('cliente_contacto:' || p_contact_id::text, 0));
  IF v_dni IS NOT NULL THEN
    PERFORM pg_advisory_xact_lock(hashtextextended('cliente_dni:' || v_dni, 0));
  END IF;

  -- Relectura tras el lock: si otro proceso ya lo creó, se reutiliza.
  SELECT array_agg(c.id) INTO v_ids FROM public.clientes c
  WHERE c.activo = true AND c.kommo_contact_id = p_contact_id;
  IF COALESCE(array_length(v_ids, 1), 0) = 1 THEN
    RETURN jsonb_build_object('resultado', 'existente', 'cliente_id', v_ids[1], 'origen', 'CONTACTO');
  ELSIF COALESCE(array_length(v_ids, 1), 0) > 1 THEN
    RETURN jsonb_build_object('resultado', 'revision', 'motivo', 'ambiguo', 'detalle', 'Varios clientes con el mismo contacto Kommo.');
  END IF;

  -- Si mientras tanto apareció un cliente por documento o teléfono, no se crea: revisión.
  IF v_dni IS NOT NULL AND EXISTS (
    SELECT 1 FROM public.clientes c WHERE c.activo = true AND UPPER(TRIM(c.dni)) = v_dni
  ) THEN
    RETURN jsonb_build_object('resultado', 'revision', 'motivo', 'conflicto', 'detalle', 'Ya existe un cliente con ese documento.');
  END IF;
  IF v_tel IS NOT NULL THEN
    v_digits := regexp_replace(v_tel, '\D', '', 'g');
    v_mobile := CASE WHEN length(v_digits) = 11 AND left(v_digits, 2) = '51' THEN substring(v_digits from 3) ELSE v_digits END;
    v_var := CASE WHEN length(v_mobile) = 9 AND left(v_mobile, 1) = '9'
                  THEN ARRAY[v_mobile, '51' || v_mobile, '+51' || v_mobile, v_tel]
                  ELSE ARRAY[v_digits, v_tel] END;
    IF EXISTS (SELECT 1 FROM public.clientes c WHERE c.activo = true AND c.telefono = ANY(v_var)) THEN
      RETURN jsonb_build_object('resultado', 'revision', 'motivo', 'conflicto', 'detalle', 'Ya existe un cliente con ese teléfono.');
    END IF;
  END IF;

  INSERT INTO public.clientes (nombre, dni, telefono, direccion, activo, kommo_contact_id, acepta_datos_personales)
  VALUES (v_nombre, v_dni, v_tel, v_dir, true, p_contact_id, false)
  RETURNING id INTO v_id;

  RETURN jsonb_build_object('resultado', 'creado', 'cliente_id', v_id, 'origen', 'NUEVO');
END;
$function$;

REVOKE EXECUTE ON FUNCTION public.kommo_alta_cliente_inbound(bigint, text, text, text, text) FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION public.kommo_alta_cliente_inbound(bigint, text, text, text, text) FROM anon;
REVOKE EXECUTE ON FUNCTION public.kommo_alta_cliente_inbound(bigint, text, text, text, text) FROM authenticated;
GRANT EXECUTE ON FUNCTION public.kommo_alta_cliente_inbound(bigint, text, text, text, text) TO service_role;

-- convert_kommo_prereserva: respeta el cliente asignado y no elige con LIMIT 1.
CREATE OR REPLACE FUNCTION public.convert_kommo_prereserva(p_prereserva_id uuid, p_user_id uuid)
 RETURNS TABLE(numero_contrato text, cliente_id uuid, cantidad_disfraces integer, kommo_lead_id bigint)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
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
  v_ids          uuid[];
  v_ids_contacto uuid[];
  v_ids_dni      uuid[];
  v_ids_tel      uuid[];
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

  -- Fase 1 inbound (2026-10-19): el cliente ya determinado manda; sin LIMIT 1.
  IF v_pre.cliente_id IS NOT NULL THEN
    SELECT c.id INTO v_cliente_id
    FROM public.clientes c
    WHERE c.id = v_pre.cliente_id AND c.activo = true
    FOR UPDATE;
    IF v_cliente_id IS NULL THEN
      RAISE EXCEPTION 'El cliente asignado a la prereserva no existe o está inactivo: requiere revisión.';
    END IF;
    v_origen := COALESCE(v_pre.cliente_match_origen, 'ASIGNADO');
  ELSE
    -- Locks en orden fijo (contacto → documento) para serializar altas concurrentes.
    IF v_pre.kommo_contact_id IS NOT NULL THEN
      PERFORM pg_advisory_xact_lock(hashtextextended('cliente_contacto:' || v_pre.kommo_contact_id::text, 0));
    END IF;
    PERFORM pg_advisory_xact_lock(hashtextextended('cliente_dni:' || UPPER(v_dni), 0));

    IF v_pre.kommo_contact_id IS NOT NULL THEN
      SELECT array_agg(c.id) INTO v_ids_contacto FROM public.clientes c
      WHERE c.activo = true AND c.kommo_contact_id = v_pre.kommo_contact_id;
    END IF;
    SELECT array_agg(c.id) INTO v_ids_dni FROM public.clientes c
    WHERE c.activo = true AND TRIM(c.dni) = v_dni;
    SELECT array_agg(c.id) INTO v_ids_tel FROM public.clientes c
    WHERE c.activo = true AND c.telefono = ANY(v_variantes);

    IF COALESCE(array_length(v_ids_contacto, 1), 0) > 0 THEN
      v_origen := 'CONTACTO'; v_ids := v_ids_contacto;
    ELSIF COALESCE(array_length(v_ids_dni, 1), 0) > 0 THEN
      v_origen := 'DNI'; v_ids := v_ids_dni;
    ELSIF COALESCE(array_length(v_ids_tel, 1), 0) > 0 THEN
      v_origen := 'TELEFONO'; v_ids := v_ids_tel;
    END IF;

    IF v_ids IS NOT NULL THEN
      IF array_length(v_ids, 1) > 1 THEN
        RAISE EXCEPTION 'Varios clientes coinciden por % (%): requiere revisión.', v_origen, array_length(v_ids, 1);
      END IF;
      v_cliente_id := v_ids[1];
      IF (v_ids_contacto IS NOT NULL AND v_ids_contacto <> ARRAY[v_cliente_id])
         OR (v_ids_dni IS NOT NULL AND v_ids_dni <> ARRAY[v_cliente_id])
         OR (v_ids_tel IS NOT NULL AND v_ids_tel <> ARRAY[v_cliente_id]) THEN
        RAISE EXCEPTION 'Conflicto de identidad: contacto, documento y teléfono apuntan a clientes distintos. Requiere revisión.';
      END IF;
    END IF;
  END IF;

  -- Sin candidatos: alta (comportamiento previo, ya bajo los locks de contacto y documento).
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
$function$;

REVOKE EXECUTE ON FUNCTION public.convert_kommo_prereserva(uuid, uuid) FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION public.convert_kommo_prereserva(uuid, uuid) FROM anon;
REVOKE EXECUTE ON FUNCTION public.convert_kommo_prereserva(uuid, uuid) FROM authenticated;
GRANT EXECUTE ON FUNCTION public.convert_kommo_prereserva(uuid, uuid) TO service_role;