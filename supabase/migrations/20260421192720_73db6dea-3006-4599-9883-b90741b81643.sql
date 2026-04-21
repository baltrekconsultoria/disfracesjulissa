
INSERT INTO public.permissions (module, action)
VALUES ('dashboard', 'view')
ON CONFLICT DO NOTHING;

INSERT INTO public.role_permissions (role_id, permission_id)
SELECT r.id, p.id
FROM public.roles r
CROSS JOIN public.permissions p
WHERE r.nombre ILIKE 'admin%'
  AND p.module = 'dashboard' AND p.action = 'view'
  AND NOT EXISTS (
    SELECT 1 FROM public.role_permissions rp
    WHERE rp.role_id = r.id AND rp.permission_id = p.id
  );
