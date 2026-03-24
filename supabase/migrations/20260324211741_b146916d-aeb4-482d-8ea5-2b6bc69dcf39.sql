-- Update profile data for Roberto Archimbaud
UPDATE public.profiles 
SET nombre_completo = 'ROBERTO ARCHIMBAUD',
    apellidos = 'ARCHIMBAUD',
    celular = '975903258',
    dni = '46753956',
    role_id = '4a25e646-9a46-452a-9dc9-78d5afe4cc2a'
WHERE id = '7a154cf0-3f80-40f1-b818-c20067a4a10d';

-- Ensure admin role exists in user_roles
DELETE FROM public.user_roles WHERE user_id = '7a154cf0-3f80-40f1-b818-c20067a4a10d';
INSERT INTO public.user_roles (user_id, role) VALUES ('7a154cf0-3f80-40f1-b818-c20067a4a10d', 'admin');

-- Update auth email to match new DNI
UPDATE auth.users SET email = '46753956@disfracesjulissa.app' WHERE id = '7a154cf0-3f80-40f1-b818-c20067a4a10d';