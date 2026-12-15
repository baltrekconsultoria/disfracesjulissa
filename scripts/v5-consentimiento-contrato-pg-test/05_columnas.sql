ALTER TABLE public.clientes ADD COLUMN acepta_datos_personales boolean;
ALTER TABLE public.contratos ADD COLUMN sellado_at timestamptz, ADD COLUMN cliente_telefono_snapshot text;
ALTER TABLE public.alquileres ADD COLUMN firma_cliente text, ADD COLUMN firma_cliente_at timestamptz, ADD COLUMN firma_cliente_by uuid, ADD COLUMN descuento numeric;
