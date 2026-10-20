import { beforeEach, describe, expect, it, vi } from "vitest";

const resolveKommoContact = vi.fn(async () => ({ tipo: 'unico', contact_id: 76347599 }));
const MockKommoError = vi.hoisted(() => class extends Error { constructor(message: string, public status = 0, public retryable = true) { super(message); } });
const createLead = vi.fn(async () => 999);
const findOrCreateContact = vi.fn(async () => 777);
const getLeadsDeContacto = vi.fn(async () => [] as unknown[]);
const getLeadWithContacts = vi.fn(async (_cfg: unknown, leadId: number) => ({
  id: leadId,
  name: "LEAD DEMO",
  pipeline_id: 100,
  status_id: 9,
  _embedded: { contacts: [{ id: 76347599, is_main: true }] },
}));
let pipelineConfigurado: number | null = null;

vi.mock("../../supabase/functions/_shared/kommo.ts", () => ({
  KommoError: MockKommoError,
  resolveKommoContact: (...a: unknown[]) => resolveKommoContact(...(a as [])),
  createLead: (...a: unknown[]) => createLead(...(a as [])),
  findOrCreateContact: (...a: unknown[]) => findOrCreateContact(...(a as [])),
  getLeadWithContacts: (...a: unknown[]) => getLeadWithContacts(...(a as [never, never])),
  envNumber: () => pipelineConfigurado,
  getLeadsDeContacto: (...a: unknown[]) => getLeadsDeContacto(...(a as [])),
  getContactLeadsPaginated: (...a: unknown[]) => getLeadsDeContacto(...(a as [])),
  uncertainCreation: () => false,
}));

import { resolveLeadForContrato } from "../../supabase/functions/_shared/contrato-lead.ts";

const ctx = {
  numeroContrato: "000401",
  clienteId: "cli-1",
  clienteNombre: "CLIENTE DEMO",
  clienteDni: "12345678",
  clienteTelefono: "51987654321",
  total: 90,
  disfraces: [],
  fechaRecoge: null,
  fechaDevuelve: null,
  alquilerIds: ["alq-1", "alq-2"],
} as any;

interface FakeResult { data?: unknown; error?: unknown }

/** Cliente Supabase simulado: devuelve por tabla lo que pida cada caso. */
function makeAdmin(opts: {
  envios?: FakeResult;
  alquileres?: FakeResult;
  cliente?: FakeResult;
  assigned?: FakeResult;
}) {
  const updates: { tabla: string; payload: any }[] = [];

  let persistedLead: number | null = null;
  const from = vi.fn((tabla: string) => {
    let patch: any = null; let other = false;
    const chain: any = {
      select: () => chain,
      eq: () => chain,
      in: () => chain,
      not: () => chain,
      is: () => chain,
      neq: () => { other = true; return chain; },
      insert: () => Promise.resolve({ error: null }),
      delete: () => chain,
      limit: () => Promise.resolve(opts.envios ?? { data: [], error: null }),
      maybeSingle: () => Promise.resolve(patch?.kommo_contact_id ? { data: { kommo_contact_id: patch.kommo_contact_id }, error: null } : opts.cliente ?? { data: { kommo_contact_id: null }, error: null }),
      update: (payload: any) => {
        patch = payload; updates.push({ tabla, payload });
        if (tabla === "alquileres" && payload.kommo_lead_id) persistedLead = payload.kommo_lead_id;
        return chain;
      },
      then: (resolve: any) =>
        resolve(
          tabla === "alquileres"
            ? (other ? (opts.assigned ?? { data: [], error: null })
              : patch ? { data: null, error: null }
              : (opts.alquileres?.data as unknown[] | undefined)?.length || opts.alquileres?.error ? opts.alquileres
              : persistedLead ? { data: [{ kommo_lead_id: persistedLead }], error: null }
              : opts.alquileres ?? { data: [], error: null })
            : tabla === "kommo_envios"
              ? (opts.envios ?? { data: [], error: null })
              : { data: null, error: null },
        ),
    };
    return chain;
  });

  return { admin: { from } as any, updates };
}

beforeEach(() => {
  resolveKommoContact.mockReset(); resolveKommoContact.mockResolvedValue({ tipo: 'unico', contact_id: 76347599 });
  createLead.mockClear();
  findOrCreateContact.mockClear();
  getLeadWithContacts.mockClear();
  pipelineConfigurado = 100;
  getLeadsDeContacto.mockReset();
  getLeadsDeContacto.mockResolvedValue([]);
  getLeadWithContacts.mockImplementation(async (_cfg: unknown, leadId: number) => ({
    id: leadId,
    name: "LEAD DEMO",
    pipeline_id: 100,
    status_id: 9,
    _embedded: { contacts: [{ id: 76347599, is_main: true }] },
  }));
});

describe("resolveLeadForContrato — RUTA A: lead existente es fuente de verdad", () => {
  it('conflicting cached contact and permanent contact fail closed', async () => {
    await expect(resolveLeadForContrato(makeAdmin({ envios: { data: [{ kommo_contact_id: 1, kommo_lead_id: 10 }] },
      cliente: { data: { kommo_contact_id: 2 } } }).admin, {} as any, ctx)).rejects.toThrow(/son distintos/);
    expect(createLead).not.toHaveBeenCalled(); expect(findOrCreateContact).not.toHaveBeenCalled();
  });
  it("CASO 1: lead válido + contacto principal → usa exactamente ambos IDs", async () => {
    const { admin, updates } = makeAdmin({ envios: { data: [{ kommo_contact_id: null, kommo_lead_id: 62104171 }], error: null } });
    const res = await resolveLeadForContrato(admin, {} as any, ctx);
    expect(res).toEqual({ contactId: 76347599, leadId: 62104171, created: false });
    expect(updates.some((u) => u.tabla === "clientes" && u.payload.kommo_contact_id === 76347599)).toBe(true);
    expect(updates.some((u) => u.tabla === "alquileres" && u.payload.kommo_lead_id === 62104171)).toBe(true);
  });

  it("CASO 2 y 3: resuelve el CRM aunque el cliente local no tenga teléfono ni DNI", async () => {
    const { admin } = makeAdmin({ envios: { data: [{ kommo_lead_id: 62104171 }], error: null } });
    resolveKommoContact.mockResolvedValue({ tipo: 'sin_candidatos' } as never);
    await expect(resolveLeadForContrato(admin, {} as any, {
      ...ctx, clienteTelefono: null, clienteDni: null,
    })).rejects.toThrow(/inequívocamente compatible/);
    expect(findOrCreateContact).not.toHaveBeenCalled();
  });

  it("CASO 4 y 5: con lead persistido NO se invoca findOrCreateContact ni createLead", async () => {
    const { admin } = makeAdmin({
      envios: { data: [], error: null },
      alquileres: { data: [{ kommo_lead_id: 62104171 }], error: null },
    });
    await resolveLeadForContrato(admin, {} as any, ctx);
    expect(findOrCreateContact).not.toHaveBeenCalled();
    expect(createLead).not.toHaveBeenCalled();
  });

  it("CASO 6: el teléfono local apunta a otro contacto → no cambia el contacto del lead", async () => {
    resolveKommoContact.mockResolvedValue({ tipo: 'unico', contact_id: 555000 });
    findOrCreateContact.mockResolvedValue(555000 as never);
    const { admin } = makeAdmin({ envios: { data: [{ kommo_lead_id: 62104171 }], error: null } });
    await expect(resolveLeadForContrato(admin, {} as any, ctx)).rejects.toThrow(/inequívocamente compatible/);
    expect(findOrCreateContact).not.toHaveBeenCalled();
    findOrCreateContact.mockResolvedValue(777 as never);
  });

  it("CASO 7: clientes.kommo_contact_id distinto → fail-closed", async () => {
    const { admin, updates } = makeAdmin({
      envios: { data: [{ kommo_lead_id: 62104171 }], error: null },
      cliente: { data: { kommo_contact_id: 111 }, error: null },
    });
    await expect(resolveLeadForContrato(admin, {} as any, ctx)).rejects.toThrow(/son distintos/);
    expect(updates).toHaveLength(0);
    expect(createLead).not.toHaveBeenCalled();
  });

  it("CASO 8: clientes.kommo_contact_id null → persiste el contacto real del lead", async () => {
    const { admin, updates } = makeAdmin({
      envios: { data: [{ kommo_lead_id: 62104171 }], error: null },
      cliente: { data: { kommo_contact_id: null }, error: null },
    });
    const res = await resolveLeadForContrato(admin, {} as any, ctx);
    expect(res.contactId).toBe(76347599);
    expect(updates.some((u) => u.payload.kommo_contact_id === 76347599)).toBe(true);
  });

  it("CASO 9: lead inexistente en Kommo → fail-closed, no crea nada", async () => {
    getLeadWithContacts.mockRejectedValue(new MockKommoError("404", 404, false) as never);
    const { admin } = makeAdmin({
      envios: { data: [], error: null },
      alquileres: { data: [{ kommo_lead_id: 333 }], error: null },
    });
    await expect(resolveLeadForContrato(admin, {} as any, ctx)).rejects.toThrow(/#333 no existe/);
    expect(createLead).not.toHaveBeenCalled();
    expect(findOrCreateContact).not.toHaveBeenCalled();
  });
  it('temporary persisted Lead failure is not converted into missing Lead',async()=>{
    getLeadWithContacts.mockRejectedValue(new MockKommoError('timeout',0,true));
    await expect(resolveLeadForContrato(makeAdmin({alquileres:{data:[{kommo_lead_id:333}]}}).admin,{} as any,ctx)).rejects.toMatchObject({message:'timeout',retryable:true});
    expect(createLead).not.toHaveBeenCalled();expect(findOrCreateContact).not.toHaveBeenCalled();
  });
  it('permanent Contact A with Lead Contact B blocks without persistence',async()=>{
    const {admin,updates}=makeAdmin({alquileres:{data:[{kommo_lead_id:333}]},cliente:{data:{kommo_contact_id:111}}});
    await expect(resolveLeadForContrato(admin,{} as any,ctx)).rejects.toThrow(/son distintos/);expect(updates).toHaveLength(0);
  });

  it("CASO 10: lead sin contacto → fail-closed", async () => {
    getLeadWithContacts.mockResolvedValue({ id: 62104171, pipeline_id: 100, _embedded: { contacts: [] } } as never);
    const { admin } = makeAdmin({ envios: { data: [{ kommo_lead_id: 62104171 }], error: null } });
    await expect(resolveLeadForContrato(admin, {} as any, ctx)).rejects.toThrow(/no tiene un contacto asociado/);
    expect(createLead).not.toHaveBeenCalled();
  });

  it("CASO 11: múltiples contactos sin principal inequívoco → fail-closed", async () => {
    getLeadWithContacts.mockResolvedValue({
      id: 62104171, pipeline_id: 100, _embedded: { contacts: [{ id: 1 }, { id: 2 }] },
    } as never);
    const { admin } = makeAdmin({ envios: { data: [{ kommo_lead_id: 62104171 }], error: null } });
    await expect(resolveLeadForContrato(admin, {} as any, ctx)).rejects.toThrow(/varios contactos/);
  });

  it("CASO 12: pipeline diferente → fail-closed", async () => {
    pipelineConfigurado = 999;
    const { admin } = makeAdmin({ envios: { data: [{ kommo_lead_id: 62104171 }], error: null } });
    await expect(resolveLeadForContrato(admin, {} as any, ctx)).rejects.toThrow(/otro embudo/);
    expect(createLead).not.toHaveBeenCalled();
  });

  it("CASO 14: ACEPTADO y RECIBÍ del mismo contrato reutilizan lead y contacto", async () => {
    const opts = { envios: { data: [{ kommo_contact_id: 76347599, kommo_lead_id: 62104171 }], error: null } };
    const a = await resolveLeadForContrato(makeAdmin(opts).admin, {} as any, ctx);
    const b = await resolveLeadForContrato(makeAdmin(opts).admin, {} as any, ctx);
    expect(a).toEqual(b);
    expect(a).toEqual({ contactId: 76347599, leadId: 62104171, created: false });
    expect(findOrCreateContact).not.toHaveBeenCalled();
  });

  it("dos leads distintos en el mismo contrato → error de inconsistencia", async () => {
    const { admin } = makeAdmin({
      envios: { data: [], error: null },
      alquileres: { data: [{ kommo_lead_id: 1 }, { kommo_lead_id: 2 }], error: null },
    });
    await expect(resolveLeadForContrato(admin, {} as any, ctx)).rejects.toThrow(/Inconsistencia de datos/);
    expect(createLead).not.toHaveBeenCalled();
  });

  it("error al consultar alquileres → falla cerrado sin crear lead", async () => {
    const { admin } = makeAdmin({
      envios: { data: [], error: null },
      alquileres: { data: null, error: { message: "timeout" } },
    });
    await expect(resolveLeadForContrato(admin, {} as any, ctx)).rejects.toThrow(/no se creará otro lead/);
    expect(createLead).not.toHaveBeenCalled();
  });
});

describe("resolveLeadForContrato — RUTA B: cliente local sin lead", () => {
  it('missing reference configuration blocks automatic creation', async () => {
    pipelineConfigurado = null;
    await expect(resolveLeadForContrato(makeAdmin({}).admin, {} as any, ctx)).rejects.toThrow(/configurado/);
    expect(createLead).not.toHaveBeenCalled();
  });
  it('multiple open leads block creation even if wizard was bypassed', async () => {
    getLeadsDeContacto.mockResolvedValue([{ id: 1, pipeline_id: 100, status_id: 5 }, { id: 2, pipeline_id: 100, status_id: 5 }]);
    await expect(resolveLeadForContrato(makeAdmin({}).admin, {} as any, ctx)).rejects.toThrow(/varios Leads/);
    expect(createLead).not.toHaveBeenCalled();
  });
  it('one open compatible lead is reused rather than creating another', async () => {
    getLeadsDeContacto.mockResolvedValue([{ id: 1, pipeline_id: 100, status_id: 5 }]);
    getLeadWithContacts.mockResolvedValue({ id: 1, pipeline_id: 100, _embedded: { contacts: [{ id: 777, is_main: true }] } } as never);
    expect(await resolveLeadForContrato(makeAdmin({}).admin, {} as any, ctx)).toEqual({ contactId: 777, leadId: 1, created: false });
    expect(createLead).not.toHaveBeenCalled();
  });
  it('unique Lead owned by another active contract requires a decision', async () => {
    getLeadsDeContacto.mockResolvedValue([{ id: 1, pipeline_id: 100, status_id: 5 }]);
    getLeadWithContacts.mockResolvedValue({ id: 1, pipeline_id: 100, _embedded: { contacts: [{ id: 777, is_main: true }] } } as never);
    await expect(resolveLeadForContrato(makeAdmin({ assigned: { data: [{numero_contrato:'OTHER'}] } }).admin, {} as any, ctx)).rejects.toThrow(/otra operación/);
    expect(createLead).not.toHaveBeenCalled();
  });

  it("clientes.kommo_lead_id no participa como fallback (solo se lee el contact_id)", async () => {
    pipelineConfigurado = null;
    const { admin } = makeAdmin({
      envios: { data: [], error: null },
      alquileres: { data: [], error: null },
      cliente: { data: { kommo_contact_id: 777, kommo_lead_id: 12345 }, error: null },
    });
    await expect(resolveLeadForContrato(admin, {} as any, ctx)).rejects.toThrow(/configurado/);
    expect(createLead).not.toHaveBeenCalled();
  });
});
