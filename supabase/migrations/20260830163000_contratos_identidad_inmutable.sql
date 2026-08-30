CREATE TABLE public.contratos (
  numero_contrato text PRIMARY KEY,
  cliente_id uuid NOT NULL REFERENCES public.clientes(id),
  cliente_nombre_snapshot text NOT NULL,
  cliente_dni_snapshot text,
  cliente_telefono_snapshot text,
  cliente_direccion_snapshot text,
  cliente_acepta_datos_snapshot boolean NOT NULL DEFAULT false,
  cliente_acepta_datos_at_snapshot timestamptz,
  snapshot_origen text NOT NULL DEFAULT 'CLIENTE_ACTUAL'
    CHECK (snapshot_origen IN ('CLIENTE_ACTUAL','AUDIT_PREVIO','AUDIT_ANTES','PDF_VERIFICADO','CORRECCION_LEGAL')),
  snapshot_confianza text NOT NULL DEFAULT 'MEDIA'
    CHECK (snapshot_confianza IN ('ALTA','MEDIA','REQUIERE_REVISION')),
  sellado_at timestamptz,
  sellado_por uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

GRANT SELECT ON public.contratos TO authenticated;
GRANT INSERT, UPDATE, DELETE ON public.contratos TO service_role;

ALTER TABLE public.contratos ENABLE ROW LEVEL SECURITY;

CREATE POLICY contratos_select_staff ON public.contratos
FOR SELECT TO authenticated
USING (
  public.has_role(auth.uid(), 'admin'::public.app_role)
  OR public.has_permission(auth.uid(), 'alquileres', 'read')
  OR public.has_permission(auth.uid(), 'alquileres', 'write')
  OR public.has_permission(auth.uid(), 'recepcion', 'read')
  OR public.has_permission(auth.uid(), 'recepcion', 'write')
  OR public.has_permission(auth.uid(), 'inventario', 'read')
);

CREATE TABLE public.contrato_correcciones (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  numero_contrato text NOT NULL REFERENCES public.contratos(numero_contrato),
  motivo text NOT NULL,
  antes jsonb NOT NULL,
  despues jsonb NOT NULL,
  corregido_por uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

GRANT SELECT ON public.contrato_correcciones TO authenticated;
GRANT INSERT, UPDATE, DELETE ON public.contrato_correcciones TO service_role;

ALTER TABLE public.contrato_correcciones ENABLE ROW LEVEL SECURITY;

CREATE POLICY contrato_correcciones_select_admin ON public.contrato_correcciones
FOR SELECT TO authenticated
USING (public.has_role(auth.uid(), 'admin'::public.app_role));

-- Reconstrucción histórica: estado auditado inmediatamente anterior al contrato;
-- si el primer cambio ocurrió después, usa OLD; sin evidencia, conserva el dato actual
-- y lo marca expresamente para revisión.
WITH representantes AS (
  SELECT DISTINCT ON (a.numero_contrato)
    a.numero_contrato, a.cliente_id, a.created_at,
    coalesce(a.contrato_generado_at, a.firma_cliente_at, a.created_at) AS fecha_identidad,
    a.contrato_generado_at, a.firma_cliente_at, a.user_id
  FROM public.alquileres a
  ORDER BY a.numero_contrato, a.created_at, a.id
), reconstruccion AS (
  SELECT r.*,
    c.nombre AS live_nombre, c.dni AS live_dni, c.telefono AS live_telefono,
    c.direccion AS live_direccion,
    c.acepta_datos_personales AS live_acepta,
    c.acepta_datos_personales_at AS live_acepta_at,
    previo.despues AS audit_previo,
    siguiente.antes AS audit_antes
  FROM representantes r
  JOIN public.clientes c ON c.id = r.cliente_id
  LEFT JOIN LATERAL (
    SELECT al.despues
    FROM public.audit_log al
    WHERE al.entidad = 'clientes' AND al.entidad_id = r.cliente_id
      AND al.created_at <= r.fecha_identidad
    ORDER BY al.created_at DESC LIMIT 1
  ) previo ON true
  LEFT JOIN LATERAL (
    SELECT al.antes
    FROM public.audit_log al
    WHERE al.entidad = 'clientes' AND al.entidad_id = r.cliente_id
      AND al.created_at > r.fecha_identidad AND al.antes IS NOT NULL
    ORDER BY al.created_at ASC LIMIT 1
  ) siguiente ON previo.despues IS NULL
)
INSERT INTO public.contratos (
  numero_contrato, cliente_id,
  cliente_nombre_snapshot, cliente_dni_snapshot, cliente_telefono_snapshot,
  cliente_direccion_snapshot, cliente_acepta_datos_snapshot,
  cliente_acepta_datos_at_snapshot, snapshot_origen, snapshot_confianza,
  sellado_at, sellado_por, created_at, updated_at
)
SELECT
  numero_contrato, cliente_id,
  upper(coalesce(audit_previo->>'nombre', audit_antes->>'nombre', live_nombre)),
  coalesce(audit_previo->>'dni', audit_antes->>'dni', live_dni),
  coalesce(audit_previo->>'telefono', audit_antes->>'telefono', live_telefono),
  upper(coalesce(audit_previo->>'direccion', audit_antes->>'direccion', live_direccion)),
  coalesce((audit_previo->>'acepta_datos_personales')::boolean,
           (audit_antes->>'acepta_datos_personales')::boolean, live_acepta, false),
  coalesce((audit_previo->>'acepta_datos_personales_at')::timestamptz,
           (audit_antes->>'acepta_datos_personales_at')::timestamptz, live_acepta_at),
  CASE WHEN audit_previo IS NOT NULL THEN 'AUDIT_PREVIO'
       WHEN audit_antes IS NOT NULL THEN 'AUDIT_ANTES'
       ELSE 'CLIENTE_ACTUAL' END,
  CASE WHEN audit_previo IS NOT NULL THEN 'ALTA'
       WHEN audit_antes IS NOT NULL THEN 'MEDIA'
       ELSE 'REQUIERE_REVISION' END,
  coalesce(contrato_generado_at, firma_cliente_at),
  user_id, created_at, now()
FROM reconstruccion;

ALTER TABLE public.alquileres
  ADD CONSTRAINT alquileres_contrato_fkey
  FOREIGN KEY (numero_contrato) REFERENCES public.contratos(numero_contrato)
  DEFERRABLE INITIALLY DEFERRED;

CREATE OR REPLACE FUNCTION public.fn_asegurar_contrato_identidad()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE v_cliente public.clientes%ROWTYPE;
BEGIN
  SELECT * INTO v_cliente FROM public.clientes WHERE id = NEW.cliente_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'Cliente no encontrado'; END IF;
  IF btrim(coalesce(v_cliente.nombre, '')) = '' THEN
    RAISE EXCEPTION 'El cliente debe tener nombre antes de generar el contrato';
  END IF;

  INSERT INTO public.contratos (
    numero_contrato, cliente_id, cliente_nombre_snapshot, cliente_dni_snapshot,
    cliente_telefono_snapshot, cliente_direccion_snapshot,
    cliente_acepta_datos_snapshot, cliente_acepta_datos_at_snapshot,
    snapshot_origen, snapshot_confianza
  ) VALUES (
    NEW.numero_contrato, NEW.cliente_id, upper(v_cliente.nombre), v_cliente.dni,
    v_cliente.telefono, upper(v_cliente.direccion),
    coalesce(v_cliente.acepta_datos_personales, false), v_cliente.acepta_datos_personales_at,
    'CLIENTE_ACTUAL', 'ALTA'
  ) ON CONFLICT (numero_contrato) DO NOTHING;

  IF EXISTS (
    SELECT 1 FROM public.contratos c
    WHERE c.numero_contrato = NEW.numero_contrato AND c.cliente_id <> NEW.cliente_id
  ) THEN
    RAISE EXCEPTION 'Todas las unidades del contrato deben pertenecer al mismo cliente';
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER trg_asegurar_contrato_identidad
BEFORE INSERT ON public.alquileres
FOR EACH ROW EXECUTE FUNCTION public.fn_asegurar_contrato_identidad();

CREATE OR REPLACE FUNCTION public.fn_sellar_contrato_identidad()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE v_cliente public.clientes%ROWTYPE;
BEGIN
  IF OLD.contrato_generado_at IS NULL AND NEW.contrato_generado_at IS NOT NULL THEN
    SELECT * INTO v_cliente FROM public.clientes WHERE id = NEW.cliente_id;
    UPDATE public.contratos
       SET cliente_nombre_snapshot = upper(v_cliente.nombre),
           cliente_dni_snapshot = v_cliente.dni,
           cliente_telefono_snapshot = v_cliente.telefono,
           cliente_direccion_snapshot = upper(v_cliente.direccion),
           cliente_acepta_datos_snapshot = coalesce(v_cliente.acepta_datos_personales, false),
           cliente_acepta_datos_at_snapshot = v_cliente.acepta_datos_personales_at,
           snapshot_origen = 'CLIENTE_ACTUAL', snapshot_confianza = 'ALTA',
           sellado_at = NEW.contrato_generado_at,
           sellado_por = coalesce(NEW.firma_cliente_by, auth.uid()), updated_at = now()
     WHERE numero_contrato = NEW.numero_contrato AND sellado_at IS NULL;
  END IF;

  IF OLD.contrato_generado_at IS NOT NULL AND NEW.cliente_id IS DISTINCT FROM OLD.cliente_id THEN
    RAISE EXCEPTION 'No se puede cambiar el cliente de un contrato sellado';
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER trg_sellar_contrato_identidad
BEFORE UPDATE ON public.alquileres
FOR EACH ROW EXECUTE FUNCTION public.fn_sellar_contrato_identidad();

CREATE OR REPLACE FUNCTION public.fn_proteger_contrato_identidad()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF OLD.sellado_at IS NOT NULL AND (
    NEW.cliente_id IS DISTINCT FROM OLD.cliente_id OR
    NEW.cliente_nombre_snapshot IS DISTINCT FROM OLD.cliente_nombre_snapshot OR
    NEW.cliente_dni_snapshot IS DISTINCT FROM OLD.cliente_dni_snapshot OR
    NEW.cliente_telefono_snapshot IS DISTINCT FROM OLD.cliente_telefono_snapshot OR
    NEW.cliente_direccion_snapshot IS DISTINCT FROM OLD.cliente_direccion_snapshot OR
    NEW.cliente_acepta_datos_snapshot IS DISTINCT FROM OLD.cliente_acepta_datos_snapshot OR
    NEW.cliente_acepta_datos_at_snapshot IS DISTINCT FROM OLD.cliente_acepta_datos_at_snapshot
  ) THEN
    RAISE EXCEPTION 'La identidad de un contrato sellado es inmutable';
  END IF;
  NEW.updated_at := now();
  RETURN NEW;
END;
$$;

CREATE TRIGGER trg_proteger_contrato_identidad
BEFORE UPDATE ON public.contratos
FOR EACH ROW EXECUTE FUNCTION public.fn_proteger_contrato_identidad();

CREATE OR REPLACE FUNCTION public.corregir_identidad_contrato(
  _numero_contrato text, _nombre text, _dni text, _telefono text,
  _direccion text, _motivo text
) RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE v_uid uuid := auth.uid(); v_antes jsonb; v_despues jsonb;
BEGIN
  IF v_uid IS NULL OR NOT public.has_role(v_uid, 'admin'::public.app_role) THEN
    RAISE EXCEPTION 'Solo un administrador puede registrar una corrección legal';
  END IF;
  IF length(btrim(coalesce(_motivo, ''))) < 10 THEN
    RAISE EXCEPTION 'El motivo debe tener al menos 10 caracteres';
  END IF;
  SELECT to_jsonb(c) INTO v_antes FROM public.contratos c
   WHERE c.numero_contrato = _numero_contrato FOR UPDATE;
  IF v_antes IS NULL THEN RAISE EXCEPTION 'Contrato no encontrado'; END IF;

  ALTER TABLE public.contratos DISABLE TRIGGER trg_proteger_contrato_identidad;
  UPDATE public.contratos SET
    cliente_nombre_snapshot = upper(btrim(_nombre)), cliente_dni_snapshot = nullif(btrim(_dni), ''),
    cliente_telefono_snapshot = nullif(btrim(_telefono), ''),
    cliente_direccion_snapshot = upper(nullif(btrim(_direccion), '')),
    snapshot_origen = 'CORRECCION_LEGAL', snapshot_confianza = 'ALTA', updated_at = now()
  WHERE numero_contrato = _numero_contrato;
  ALTER TABLE public.contratos ENABLE TRIGGER trg_proteger_contrato_identidad;

  SELECT to_jsonb(c) INTO v_despues FROM public.contratos c WHERE c.numero_contrato = _numero_contrato;
  INSERT INTO public.contrato_correcciones(numero_contrato, motivo, antes, despues, corregido_por)
  VALUES (_numero_contrato, upper(btrim(_motivo)), v_antes, v_despues, v_uid);
  RETURN jsonb_build_object('numero_contrato', _numero_contrato, 'corregido', true);
EXCEPTION WHEN OTHERS THEN
  ALTER TABLE public.contratos ENABLE TRIGGER trg_proteger_contrato_identidad;
  RAISE;
END;
$$;

REVOKE ALL ON FUNCTION public.corregir_identidad_contrato(text,text,text,text,text,text) FROM public;
GRANT EXECUTE ON FUNCTION public.corregir_identidad_contrato(text,text,text,text,text,text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.corregir_identidad_contrato(text,text,text,text,text,text) TO service_role;
