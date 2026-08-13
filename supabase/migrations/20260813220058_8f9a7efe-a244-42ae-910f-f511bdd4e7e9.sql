DROP POLICY IF EXISTS contratos_insert_staff ON storage.objects;
CREATE POLICY contratos_insert_staff ON storage.objects
  FOR INSERT TO authenticated
  WITH CHECK (
    bucket_id = 'contratos'
    AND lower(right(name, 4)) = '.pdf'
    AND coalesce(metadata->>'mimetype', 'application/pdf') = 'application/pdf'
    AND coalesce((metadata->>'size')::bigint, 0) <= 10485760
    AND (has_role(auth.uid(), 'admin'::app_role) OR has_permission(auth.uid(), 'alquileres', 'write'))
  );

DROP POLICY IF EXISTS contratos_update_staff ON storage.objects;
CREATE POLICY contratos_update_staff ON storage.objects
  FOR UPDATE TO authenticated
  USING (
    bucket_id = 'contratos'
    AND (has_role(auth.uid(), 'admin'::app_role) OR has_permission(auth.uid(), 'alquileres', 'write'))
  )
  WITH CHECK (
    bucket_id = 'contratos'
    AND lower(right(name, 4)) = '.pdf'
    AND coalesce(metadata->>'mimetype', 'application/pdf') = 'application/pdf'
    AND coalesce((metadata->>'size')::bigint, 0) <= 10485760
    AND (has_role(auth.uid(), 'admin'::app_role) OR has_permission(auth.uid(), 'alquileres', 'write'))
  );