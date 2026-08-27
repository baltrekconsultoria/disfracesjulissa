import { describe, expect, it, vi } from "vitest";
import { parseLeadIdParam, buscarContratosConLead } from "@/lib/kommoLead";
import { buildGrupoCommon, type AlquilerGrupoInsert } from "@/hooks/useAlquileres";

/** Cliente de lectura simulado para `alquileres.kommo_lead_id`. */
function makeClient(result: { data?: unknown; error?: unknown }) {
  const eq = vi.fn(async () => ({ data: result.data ?? null, error: result.error ?? null }));
  const select = vi.fn(() => ({ eq }));
  const from = vi.fn(() => ({ select }));
  return { client: { from } as any, from, select, eq };
}

const basePayload: AlquilerGrupoInsert = {
  items: [
    { disfraz_id: "d1", almacen_origen_id: "a1", requiere_traslado: false },
    { disfraz_id: "d2", almacen_origen_id: "a1", requiere_traslado: true },
    { disfraz_id: "d3", almacen_origen_id: "a1", requiere_traslado: false },
  ],
  cliente_id: "cli-1",
  almacen_destino_id: "a2",
};

describe("parseLeadIdParam — lead_id desde URL o campo manual", () => {
  it("CASO 1: lead_id válido desde URL", () => {
    expect(parseLeadIdParam("62620625")).toEqual({ ok: true, leadId: 62620625 });
    expect(parseLeadIdParam(" 62620625 ")).toEqual({ ok: true, leadId: 62620625 });
  });

  it("CASO 2: lead_id inválido desde URL no se persiste", () => {
    for (const raw of ["abc", "-5", "0", "12.5", "1e3", "12 34", "٣٤"]) {
      const r = parseLeadIdParam(raw);
      expect(r.ok, `debería rechazar "${raw}"`).toBe(false);
      if (!r.ok) expect(r.reason).toBe("invalid");
    }
  });

  it("CASO 3: lead manual válido / vacío se trata como ausencia de lead", () => {
    expect(parseLeadIdParam("777001")).toEqual({ ok: true, leadId: 777001 });
    const vacio = parseLeadIdParam("");
    expect(vacio.ok).toBe(false);
    if (!vacio.ok) expect(vacio.reason).toBe("empty");
    const nulo = parseLeadIdParam(null);
    expect(nulo.ok).toBe(false);
    if (!nulo.ok) expect(nulo.reason).toBe("empty");
  });
});

describe("buildGrupoCommon — persistencia del vínculo", () => {
  it("CASO 4: multi-disfraz persiste el MISMO kommo_lead_id en todas las filas", () => {
    const common = buildGrupoCommon({ ...basePayload, kommo_lead_id: 62620625 });
    // baseCommon se esparce en cada insert del grupo: todas las filas comparten el valor.
    const filas = basePayload.items.map((it) => ({ ...common, disfraz_id: it.disfraz_id })) as { disfraz_id: string; kommo_lead_id: unknown }[];
    expect(filas).toHaveLength(3);
    expect(new Set(filas.map((f) => f.kommo_lead_id))).toEqual(new Set([62620625]));
  });

  it("CASO 5: sin lead_id → kommo_lead_id null (comportamiento actual)", () => {
    expect(buildGrupoCommon(basePayload).kommo_lead_id).toBeNull();
    expect(buildGrupoCommon({ ...basePayload, kommo_lead_id: null }).kommo_lead_id).toBeNull();
    // Valores no válidos jamás llegan a la base de datos.
    expect(buildGrupoCommon({ ...basePayload, kommo_lead_id: -3 }).kommo_lead_id).toBeNull();
    expect(buildGrupoCommon({ ...basePayload, kommo_lead_id: 0 }).kommo_lead_id).toBeNull();
  });

  it("conserva el resto de campos del contrato", () => {
    const common = buildGrupoCommon({ ...basePayload, total: 90, medio_pago: "YAPE" });
    expect(common.cliente_id).toBe("cli-1");
    expect(common.total).toBe(90);
    expect(common.medio_pago).toBe("YAPE");
  });
});

describe("buscarContratosConLead — prevención de reutilización accidental", () => {
  it("CASO 6: lead ya asociado a otro numero_contrato → se devuelve para advertir", async () => {
    const { client, eq } = makeClient({
      data: [{ numero_contrato: "000402" }, { numero_contrato: "000402" }, { numero_contrato: "000377" }],
    });
    const res = await buscarContratosConLead(client, 62620625);
    expect(res).toEqual({ numeros: ["000377", "000402"], errored: false });
    expect(eq).toHaveBeenCalledWith("kommo_lead_id", 62620625);
  });

  it("lead libre → sin advertencia", async () => {
    const { client } = makeClient({ data: [] });
    expect(await buscarContratosConLead(client, 999)).toEqual({ numeros: [], errored: false });
  });

  it("error de consulta → se informa sin romper la creación", async () => {
    const { client } = makeClient({ data: null, error: { message: "timeout" } });
    expect(await buscarContratosConLead(client, 999)).toEqual({ numeros: [], errored: true });
  });
});
