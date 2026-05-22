
-- Tabla de taxonomías (listas desplegables editables)
CREATE TABLE public.taxonomias (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tipo text NOT NULL,
  valor text NOT NULL,
  parent_valor text,
  orden integer NOT NULL DEFAULT 0,
  activo boolean NOT NULL DEFAULT true,
  created_by uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- Único por tipo + valor + parent (con coalesce para tratar null)
CREATE UNIQUE INDEX idx_taxonomias_unique
  ON public.taxonomias (tipo, valor, COALESCE(parent_valor, ''));

CREATE INDEX idx_taxonomias_tipo_activo ON public.taxonomias (tipo, activo);

ALTER TABLE public.taxonomias ENABLE ROW LEVEL SECURITY;

-- SELECT abierto a authenticated (las listas se usan en toda la app)
CREATE POLICY taxonomias_select_authenticated
  ON public.taxonomias FOR SELECT TO authenticated
  USING (true);

-- INSERT/UPDATE solo admin
CREATE POLICY taxonomias_insert_admin
  ON public.taxonomias FOR INSERT TO authenticated
  WITH CHECK (has_role(auth.uid(), 'admin'::app_role));

CREATE POLICY taxonomias_update_admin
  ON public.taxonomias FOR UPDATE TO authenticated
  USING (has_role(auth.uid(), 'admin'::app_role));

-- Trigger de updated_at
CREATE TRIGGER trg_taxonomias_updated_at
  BEFORE UPDATE ON public.taxonomias
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

-- Trigger de auditoría
CREATE TRIGGER trg_taxonomias_audit
  AFTER INSERT OR UPDATE ON public.taxonomias
  FOR EACH ROW EXECUTE FUNCTION public.fn_audit_trigger();

-- ============ SEED ============

-- tipo_disfraz
INSERT INTO public.taxonomias (tipo, valor, orden) VALUES
  ('tipo_disfraz', 'VESTUARIO', 1),
  ('tipo_disfraz', 'MUÑECO', 2);

-- categoria_vestuario
INSERT INTO public.taxonomias (tipo, valor, orden) VALUES
  ('categoria_vestuario', 'ANIMALES', 1),
  ('categoria_vestuario', 'ANIME', 2),
  ('categoria_vestuario', 'ARTICULOS', 3),
  ('categoria_vestuario', 'COMIDAS', 4),
  ('categoria_vestuario', 'DEPORTE', 5),
  ('categoria_vestuario', 'DIBUJOS ANIMADOS', 6),
  ('categoria_vestuario', 'DISNEY', 7),
  ('categoria_vestuario', 'INFANTIL', 8),
  ('categoria_vestuario', 'NATURALEZA', 9),
  ('categoria_vestuario', 'PELICULA', 10),
  ('categoria_vestuario', 'PROFESIONES', 11),
  ('categoria_vestuario', 'SEXY', 12),
  ('categoria_vestuario', 'SUPERHEROES Y VILLANOS', 13),
  ('categoria_vestuario', 'VIDEOJUEGOS', 14);

-- subcategoria_vestuario
INSERT INTO public.taxonomias (tipo, valor, orden) VALUES
  ('subcategoria_vestuario', 'ACCION', 1),
  ('subcategoria_vestuario', 'AQUAMAN', 2),
  ('subcategoria_vestuario', 'AVATAR', 3),
  ('subcategoria_vestuario', 'BATMAN', 4),
  ('subcategoria_vestuario', 'CAPITÁN AMÉRICA', 5),
  ('subcategoria_vestuario', 'CELDA', 6),
  ('subcategoria_vestuario', 'DC', 7),
  ('subcategoria_vestuario', 'DEADPOOL', 8),
  ('subcategoria_vestuario', 'DEMON SLAYER', 9),
  ('subcategoria_vestuario', 'DISNEY', 10),
  ('subcategoria_vestuario', 'DRAGON BALL', 11),
  ('subcategoria_vestuario', 'FLASH', 12),
  ('subcategoria_vestuario', 'HEMAN', 13),
  ('subcategoria_vestuario', 'HEROES EN PIJAMAS', 14),
  ('subcategoria_vestuario', 'HOMBRE ARAÑA', 15),
  ('subcategoria_vestuario', 'JOVENES TITANES', 16),
  ('subcategoria_vestuario', 'LA FABRICA DE CHOCOLATE', 17),
  ('subcategoria_vestuario', 'LINTERNA VERDE', 18),
  ('subcategoria_vestuario', 'LOS 4 FANTÁSTICOS', 19),
  ('subcategoria_vestuario', 'LOS INCREIBLES', 20),
  ('subcategoria_vestuario', 'LOS PADRINOS MAGICOS', 21),
  ('subcategoria_vestuario', 'MARVEL', 22),
  ('subcategoria_vestuario', 'MAX STEEL', 23),
  ('subcategoria_vestuario', 'METEORO', 24),
  ('subcategoria_vestuario', 'MIRACULOUS', 25),
  ('subcategoria_vestuario', 'MORTAL KOMBAT', 26),
  ('subcategoria_vestuario', 'MUJER MARAVILLA', 27),
  ('subcategoria_vestuario', 'NARUTO', 28),
  ('subcategoria_vestuario', 'ONE PIECE', 29),
  ('subcategoria_vestuario', 'POKEMON', 30),
  ('subcategoria_vestuario', 'POWER RANGER', 31),
  ('subcategoria_vestuario', 'RANMA 1/2', 32),
  ('subcategoria_vestuario', 'SHAZAM', 33),
  ('subcategoria_vestuario', 'STAR WARS', 34),
  ('subcategoria_vestuario', 'SUPER CHICA', 35),
  ('subcategoria_vestuario', 'SUPERMAN', 36),
  ('subcategoria_vestuario', 'THOR', 37),
  ('subcategoria_vestuario', 'THUNDERCATS', 38),
  ('subcategoria_vestuario', 'TORTUGAS NINJAS', 39),
  ('subcategoria_vestuario', 'UP', 40),
  ('subcategoria_vestuario', 'VENGADORES', 41),
  ('subcategoria_vestuario', 'WAKANDA', 42),
  ('subcategoria_vestuario', 'X-MEN', 43);

-- categoria_muneco
INSERT INTO public.taxonomias (tipo, valor, orden) VALUES
  ('categoria_muneco', 'ANIMADOS', 1),
  ('categoria_muneco', 'ANIMALES', 2),
  ('categoria_muneco', 'ANIME', 3),
  ('categoria_muneco', 'BAILE', 4),
  ('categoria_muneco', 'BIBLICOS', 5),
  ('categoria_muneco', 'BRASILEROS', 6),
  ('categoria_muneco', 'BRUJAS', 7),
  ('categoria_muneco', 'CANTANTES', 8),
  ('categoria_muneco', 'CHAVO DEL 8', 9),
  ('categoria_muneco', 'CIRCO', 10),
  ('categoria_muneco', 'CONEJOS', 11),
  ('categoria_muneco', 'CORAZONES', 12),
  ('categoria_muneco', 'CUENTOS', 13),
  ('categoria_muneco', 'DEPORTES', 14),
  ('categoria_muneco', 'EGIPCIOS', 15),
  ('categoria_muneco', 'FRUTAS Y VERDURAS', 16),
  ('categoria_muneco', 'GITANOS', 17),
  ('categoria_muneco', 'GRIEGOS', 18),
  ('categoria_muneco', 'HADAS', 19),
  ('categoria_muneco', 'HAWAIANOS', 20),
  ('categoria_muneco', 'HEROES DE LA PATRIA', 21),
  ('categoria_muneco', 'MEDIVAL', 22),
  ('categoria_muneco', 'MUÑECOS PERUANOS', 23),
  ('categoria_muneco', 'NAVIDAD', 24),
  ('categoria_muneco', 'PAISES', 25),
  ('categoria_muneco', 'PAYASOS', 26),
  ('categoria_muneco', 'PELICULA', 27),
  ('categoria_muneco', 'PIRATAS', 28),
  ('categoria_muneco', 'PRINCESAS', 29),
  ('categoria_muneco', 'PROFESIONES', 30),
  ('categoria_muneco', 'SEXY', 31),
  ('categoria_muneco', 'SIRENAS', 32),
  ('categoria_muneco', 'SUPERHEROES', 33),
  ('categoria_muneco', 'TERROR', 34),
  ('categoria_muneco', 'TIPICOS', 35),
  ('categoria_muneco', 'VENECIANOS', 36),
  ('categoria_muneco', 'VILLANOS', 37),
  ('categoria_muneco', 'VIRREYNAL', 38);

-- temporada
INSERT INTO public.taxonomias (tipo, valor, orden) VALUES
  ('temporada', '28 DE JULIO', 1),
  ('temporada', 'CARNAVAL', 2),
  ('temporada', 'HALLOWEEN', 3),
  ('temporada', 'NAVIDAD', 4),
  ('temporada', 'PRIMAVERA', 5),
  ('temporada', 'SAN VALENTIN', 6),
  ('temporada', 'SEMANA SANTA', 7);

-- talla (parent_valor = genero)
INSERT INTO public.taxonomias (tipo, valor, parent_valor, orden) VALUES
  ('talla', 'XS', 'adulto', 1),
  ('talla', 'S', 'adulto', 2),
  ('talla', 'M', 'adulto', 3),
  ('talla', 'L', 'adulto', 4),
  ('talla', 'XL', 'adulto', 5),
  ('talla', 'XXL', 'adulto', 6),
  ('talla', '1', 'niño', 1),
  ('talla', '2', 'niño', 2),
  ('talla', '4', 'niño', 3),
  ('talla', '6', 'niño', 4),
  ('talla', '8', 'niño', 5),
  ('talla', '10', 'niño', 6),
  ('talla', '12', 'niño', 7),
  ('talla', '14', 'niño', 8),
  ('talla', '16', 'niño', 9);

-- pieza
INSERT INTO public.taxonomias (tipo, valor, orden) VALUES
  ('pieza', 'ANTIFAZ', 1), ('pieza', 'BATA', 2), ('pieza', 'BLUSA', 3),
  ('pieza', 'BODY', 4), ('pieza', 'BONBACHA', 5), ('pieza', 'BOTAS', 6),
  ('pieza', 'BRAZALETE', 7), ('pieza', 'CABEZA', 8), ('pieza', 'CALZON / TRUZA', 9),
  ('pieza', 'CAMISA', 10), ('pieza', 'CAPA', 11), ('pieza', 'CAPUCHA', 12),
  ('pieza', 'CASACA', 13), ('pieza', 'CASCO', 14), ('pieza', 'CHALECO', 15),
  ('pieza', 'CHAQUETA', 16), ('pieza', 'CODERA', 17), ('pieza', 'COLA', 18),
  ('pieza', 'COLET / LAZO', 19), ('pieza', 'COLLAR', 20), ('pieza', 'COLLARIN', 21),
  ('pieza', 'CORBATA', 22), ('pieza', 'CORREA', 23), ('pieza', 'CORREAJE', 24),
  ('pieza', 'CORSET', 25), ('pieza', 'CUERPO', 26), ('pieza', 'DRAPEADO', 27),
  ('pieza', 'ENTERIZO', 28), ('pieza', 'ESCARPINES', 29), ('pieza', 'FAJA', 30),
  ('pieza', 'FALDA', 31), ('pieza', 'GARGANTILLA', 32), ('pieza', 'GORRO', 33),
  ('pieza', 'GUANTES', 34), ('pieza', 'HOMBRERAS', 35), ('pieza', 'MASCARA', 36),
  ('pieza', 'MAYA / PANTALONETA', 37), ('pieza', 'MITONES', 38), ('pieza', 'MUSLERA', 39),
  ('pieza', 'OVEROL', 40), ('pieza', 'PALCA', 41), ('pieza', 'PANTALON', 42),
  ('pieza', 'PAÑOLETA', 43), ('pieza', 'PECHERA', 44), ('pieza', 'POLO', 45),
  ('pieza', 'PUÑERA', 46), ('pieza', 'PUÑERA DE BOBOS', 47), ('pieza', 'SACO', 48),
  ('pieza', 'SHORT', 49), ('pieza', 'SOBRE FALDA', 50), ('pieza', 'SOMBRERO', 51),
  ('pieza', 'SPANDEX', 52), ('pieza', 'TIRANTE', 53), ('pieza', 'TOCADO', 54),
  ('pieza', 'TOP', 55), ('pieza', 'TRENZAS', 56), ('pieza', 'TUNICA', 57),
  ('pieza', 'TUTU', 58), ('pieza', 'VESTIDO', 59), ('pieza', 'VINCHA', 60),
  ('pieza', 'ZAPATOS', 61);

-- tipo_lavado (semilla básica; admin podrá ampliar)
INSERT INTO public.taxonomias (tipo, valor, orden) VALUES
  ('tipo_lavado', 'LAVADO NORMAL', 1),
  ('tipo_lavado', 'LAVADO DELICADO', 2),
  ('tipo_lavado', 'LAVADO EN SECO', 3),
  ('tipo_lavado', 'PLANCHADO', 4),
  ('tipo_lavado', 'DESINFECCION', 5);
