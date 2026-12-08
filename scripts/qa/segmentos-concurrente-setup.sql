INSERT INTO public.clientes(id,nombre) VALUES ('00000000-0000-4000-8000-000000000091','QA CONCURRENCIA');
INSERT INTO public.contratos(numero_contrato,cliente_id,cliente_nombre_snapshot) VALUES ('QA-CONC','00000000-0000-4000-8000-000000000091','QA');
INSERT INTO public.disfraces(id,nombre) VALUES ('00000000-0000-4000-8000-000000000092','QA');
INSERT INTO public.alquileres(disfraz_id,cliente_id,user_id,numero_contrato,total,estado) VALUES ('00000000-0000-4000-8000-000000000092','00000000-0000-4000-8000-000000000091','00000000-0000-4000-8000-000000000001','QA-CONC',0.10,'activo');
