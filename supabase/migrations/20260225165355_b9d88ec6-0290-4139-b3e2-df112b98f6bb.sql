
-- Step 1: Add new enum values only
ALTER TYPE ubicacion_tipo ADD VALUE IF NOT EXISTS 'bloque';
ALTER TYPE ubicacion_tipo ADD VALUE IF NOT EXISTS 'seccion';
ALTER TYPE ubicacion_tipo ADD VALUE IF NOT EXISTS 'sector';
