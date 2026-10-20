/** Shared authenticated/service-role CAS; never replace an established identity. */
export async function persistContactIdCas(db: any, clienteId: string, contactId: number): Promise<void> {
  if (!Number.isSafeInteger(contactId) || contactId <= 0) throw new Error('Contact ID inválido.');
  const { data, error } = await db.from('clientes').update({ kommo_contact_id: contactId })
    .eq('id', clienteId).eq('activo', true).is('kommo_contact_id', null)
    .select('kommo_contact_id').maybeSingle();
  if (error) throw new Error('No se pudo guardar el Contacto identificado. Intenta de nuevo.');
  if (data?.kommo_contact_id === contactId) return;
  const { data: current, error: readError } = await db.from('clientes').select('kommo_contact_id')
    .eq('id', clienteId).eq('activo', true).maybeSingle();
  if (readError || current?.kommo_contact_id == null) throw new Error('No se pudo confirmar el Contacto guardado. Intenta de nuevo.');
  if (Number(current.kommo_contact_id) !== contactId) throw new Error('Conflicto de identidad: el cliente ya está vinculado a otro Contacto. No se sobrescribió.');
}