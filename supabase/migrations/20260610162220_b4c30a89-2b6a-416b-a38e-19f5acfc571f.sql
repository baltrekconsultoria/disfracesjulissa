-- Garantía a nivel base de datos: un disfraz solo puede tener UNA foto principal.
-- Esto evita que la sincronización con Drive (o cualquier otro proceso) inserte
-- múltiples fotos principales para el mismo disfraz (caso JEDY con varias fotos).
CREATE UNIQUE INDEX IF NOT EXISTS disfraz_fotos_one_principal_per_disfraz
  ON public.disfraz_fotos (disfraz_id)
  WHERE es_principal = true;