
-- Add 'adulto' and 'niño' values to disfraz_genero enum
ALTER TYPE disfraz_genero ADD VALUE IF NOT EXISTS 'adulto';
ALTER TYPE disfraz_genero ADD VALUE IF NOT EXISTS 'niño';
