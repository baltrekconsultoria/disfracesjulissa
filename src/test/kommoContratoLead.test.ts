import { beforeEach, describe, expect, it, vi } from "vitest";

const createLead = vi.fn(async () => 999);
const findOrCreateContact = vi.fn(async () => 777);
const leadExists = vi.fn(async () => true);

vi.mock("../../supabase/functions/_shared/kommo.ts", () => ({
  createLead: (...a: unknown[]) => createLead(...(a as [])),
  findOrCreateContact: (...a: unknown[]) => findOrCreateContact(...(a as [])),
  leadExists: (...a: unknown[]) => leadExists(...(a as [])),
  envNumber: () => null,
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
}) {
  const updates: { tabla: string; payload: any }[] = [];

  const from = vi.fn((tabla: string) => {
    const chain: any = {
      select: () => chain,
      eq: () => chain,
      in: () => chain,
      not: () => chain,
      limit: () => Promise.resolve(opts.envios ?? { data: [], error: null }),
      maybeSingle: () => Promise.resolve(opts.cliente ?? { data: null, error: null }),
      update: (payload: any) => {
        updates.push({ tabla, payload });
        return chain;
      },
      then: (resolve: any) =>
        resolve(
          tabla === "alquileres"
            ? (opts.alquileres ?? { data: [], error: null })
            : { data: null, error: null },
        ),
    };
    return chain;
  });

  return { admin: { from } as any, updates };
}

beforeEach(() => {
  createLead.mockClear();
  findOrCreateContact.mockClear();
  leadExists.mockClear();
  leadExists.mockResolvedValue(true as never);
});

describe("resolveLeadForContrato — idempotencia del lead por contrato", () => {
  it("CASO 1: reutiliza el lead ya presente en kommo_envios", async () => {
    const { admin } = makeAdmin({ envios: { data: [{ kommo_contact_id: 777, kommo_lead_id: 555 }], error: null } });
    const res = await resolveLeadForContrato(admin, {} as any, ctx);
    expect(res).toEqual({ contactId: 777, leadId: 555, created: false });
    expect(createLead).not.toHaveBeenCalled();
  });

  it("CASO 2: sin lead en la cola, reutiliza el único lead de alquileres", async () => {
    const { admin, updates } = makeAdmin({
      envios: { data: [], error: null },
      alquileres: { data: [{ kommo_lead_id: 444 }, { kommo_lead_id: 444 }], error: null },
    });
    const res = await resolveLeadForContrato(admin, {} as any, ctx);
    expect(res).toEqual({ contactId: 777, leadId: 444, created: false });
    expect(leadExists).toHaveBeenCalledWith({}, 444);
    expect(createLead).not.toHaveBeenCalled();
    expect(updates.some((u) => u.payload.kommo_lead_id === 444)).toBe(true);
  });

  it("CASO 3: dos leads distintos en el mismo contrato → error de inconsistencia", async () => {
    const { admin } = makeAdmin({
      envios: { data: [], error: null },
      alquileres: { data: [{ kommo_lead_id: 1 }, { kommo_lead_id: 2 }], error: null },
    });
    await expect(resolveLeadForContrato(admin, {} as any, ctx)).rejects.toThrow(/Inconsistencia de datos/);
    expect(createLead).not.toHaveBeenCalled();
  });

  it("CASO 4: error al consultar alquileres → falla cerrado sin crear lead", async () => {
    const { admin } = makeAdmin({
      envios: { data: [], error: null },
      alquileres: { data: null, error: { message: "timeout" } },
    });
    await expect(resolveLeadForContrato(admin, {} as any, ctx)).rejects.toThrow(/no se creará otro lead/);
    expect(createLead).not.toHaveBeenCalled();
  });

  it("CASO 5: sin lead previo → crea exactamente uno y lo persiste", async () => {
    const { admin, updates } = makeAdmin({
      envios: { data: [], error: null },
      alquileres: { data: [], error: null },
    });
    const res = await resolveLeadForContrato(admin, {} as any, ctx);
    expect(res).toEqual({ contactId: 777, leadId: 999, created: true });
    expect(createLead).toHaveBeenCalledTimes(1);
    expect(updates.filter((u) => u.payload.kommo_lead_id === 999).length).toBeGreaterThan(0);
  });

  it("CASO 6 (fail-closed): lead persistido en alquileres inexistente en Kommo → error, NO crea lead", async () => {
    leadExists.mockResolvedValue(false as never);
    const { admin } = makeAdmin({
      envios: { data: [], error: null },
      alquileres: { data: [{ kommo_lead_id: 333 }], error: null },
    });
    await expect(resolveLeadForContrato(admin, {} as any, ctx)).rejects.toThrow(
      /Lead Kommo #333 .*no existe o no está disponible/,
    );
    expect(createLead).not.toHaveBeenCalled();
  });

  it("CASO 7: lead persistido en alquileres + leadExists=true → reutiliza y NO crea lead", async () => {
    leadExists.mockResolvedValue(true as never);
    const { admin } = makeAdmin({
      envios: { data: [], error: null },
      alquileres: { data: [{ kommo_lead_id: 62620625 }], error: null },
    });
    const res = await resolveLeadForContrato(admin, {} as any, ctx);
    expect(res).toEqual({ contactId: 777, leadId: 62620625, created: false });
    expect(createLead).not.toHaveBeenCalled();
  });

  it("CASO 9: sin lead persistido → createLead se ejecuta normalmente", async () => {
    leadExists.mockResolvedValue(false as never);
    const { admin } = makeAdmin({
      envios: { data: [], error: null },
      alquileres: { data: [], error: null },
    });
    const res = await resolveLeadForContrato(admin, {} as any, ctx);
    expect(res).toEqual({ contactId: 777, leadId: 999, created: true });
    expect(createLead).toHaveBeenCalledTimes(1);
  });

  it("lead proveniente de kommo_envios inexistente en Kommo → mantiene el comportamiento actual (crea)", async () => {
    leadExists.mockResolvedValue(false as never);
    const { admin } = makeAdmin({
      envios: { data: [{ kommo_contact_id: 777, kommo_lead_id: 555 }], error: null },
    });
    const res = await resolveLeadForContrato(admin, {} as any, ctx);
    expect(res).toEqual({ contactId: 777, leadId: 999, created: true });
    expect(createLead).toHaveBeenCalledTimes(1);
  });


  it("clientes.kommo_lead_id no participa como fallback (solo se lee el contact_id)", async () => {
    const { admin } = makeAdmin({
      envios: { data: [], error: null },
      alquileres: { data: [], error: null },
      cliente: { data: { kommo_contact_id: 777, kommo_lead_id: 12345 }, error: null },
    });
    const res = await resolveLeadForContrato(admin, {} as any, ctx);
    expect(res.leadId).not.toBe(12345);
    expect(createLead).toHaveBeenCalledTimes(1);
  });
});
