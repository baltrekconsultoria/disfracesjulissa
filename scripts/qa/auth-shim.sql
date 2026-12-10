-- The postgres-only image has a minimal auth schema, not the Auth service.
ALTER TABLE auth.users ADD COLUMN IF NOT EXISTS email_confirmed_at timestamptz;
