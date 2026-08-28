import { afterEach, describe, expect, it, vi } from "vitest";

const {
  aplicarEtapaLead,
} = await import("../../supabase/functions/_shared/envio-cola.ts");
const { STAGE_VERIFY_DELAYS_MS } = await import("../../supabase/functions/_shared/kommo.ts");

const cfg = { subdomain: "demo", token: "TOKEN_TEST" } as any;
const LEAD = 62620625;
const PIPELINE = 12309759;
const STAGE_ACEPTADO = 96344683;
const STAGE_RECIBI = 95238179;

interface Call { url: string; method: string; body: any }

/**
 * fetch simulado de la API v4 de Kommo. `gets` es la secuencia de estados que
 * devuelve el lead en cada lectura (la última se repite). Nunca sale a red.
 */
function stubKommo(gets: Array<{ id?: number | null; pipeline_id?: number | null; status_id?: number | null } | { __status: number }>) {
  const calls: Call[] = [];
  let g = 0;
  const fetchMock = vi.fn(async (url: string, init?: any) => {
    const method = (init?.method ?? "GET").toUpperCase();
    calls.push({ url, method, body: init?.body ? JSON.parse(init.body) : null });
    if (method === "GET") {
      const cur = gets[Math.min(g, gets.length - 1)];
      g++;
      if (cur && (cur as any).__status) {
        return new Response(JSON.stringify({ detail: "boom" }), { status: (cur as any).__status });
      }
      return new Response(JSON.stringify(cur), { status: 200, headers: { "Content-Type": "application/json" } });
    }
    return new Response(JSON.stringify({ id: LEAD }), { status: 200, headers: { "Content-Type": "application/json" } });
  });
  vi.stubGlobal("fetch", fetchMock);
  return calls;
}

const noSleep = { sleep: async () => {} };
const patches = (calls: Call[]) => calls.filter((c) => c.method === "PATCH");
const gets = (calls: Call[]) => calls.filter((c) => c.method === "GET");

afterEach(() => vi.unstubAllGlobals());

describe("aplicarEtapaLead — endurecimiento del movimiento de etapa", () => {
  it("1. ACEPTADO usa el stage de KOMMO_STAGE_ACEPTADO_ID", async () => {
    const calls = stubKommo([
      { id: LEAD, pipeline_id: PIPELINE, status_id: 1 },
      { id: LEAD, pipeline_id: PIPELINE, status_id: STAGE_ACEPTADO },
    ]);
    const w: string[] = [];
    const r = await aplicarEtapaLead(cfg, LEAD, [], STAGE_ACEPTADO, PIPELINE, w, noSleep);
    expect(patches(calls)[0].body).toEqual({ status_id: STAGE_ACEPTADO, pipeline_id: PIPELINE });
    expect(r).toEqual({ id: LEAD, pipelineId: PIPELINE, statusId: STAGE_ACEPTADO });
  });

  it("2. RECIBI usa el stage de KOMMO_STAGE_ENTREGADO_ID", async () => {
    const calls = stubKommo([
      { id: LEAD, pipeline_id: PIPELINE, status_id: STAGE_ACEPTADO },
      { id: LEAD, pipeline_id: PIPELINE, status_id: STAGE_RECIBI },
    ]);
    await aplicarEtapaLead(cfg, LEAD, [], STAGE_RECIBI, PIPELINE, [], noSleep);
    expect(patches(calls)[0].body.status_id).toBe(STAGE_RECIBI);
  });

  it("3. stageId presente + pipelineId ausente → fail-closed y NO PATCH", async () => {
    const calls = stubKommo([{ id: LEAD, pipeline_id: PIPELINE, status_id: 1 }]);
    await expect(aplicarEtapaLead(cfg, LEAD, [], STAGE_ACEPTADO, null, [], noSleep)).rejects.toMatchObject({
      name: "KommoError",
      retryable: false,
    });
    expect(calls).toHaveLength(0);
  });

  it("4. lead del pipeline esperado → continúa", async () => {
    const calls = stubKommo([
      { id: LEAD, pipeline_id: PIPELINE, status_id: 1 },
      { id: LEAD, pipeline_id: PIPELINE, status_id: STAGE_ACEPTADO },
    ]);
    await expect(aplicarEtapaLead(cfg, LEAD, [], STAGE_ACEPTADO, PIPELINE, [], noSleep)).resolves.toBeTruthy();
    expect(patches(calls)).toHaveLength(1);
  });

  it("5. lead de otro pipeline → fail-closed y NO PATCH", async () => {
    const calls = stubKommo([{ id: LEAD, pipeline_id: 999, status_id: 1 }]);
    await expect(aplicarEtapaLead(cfg, LEAD, [], STAGE_ACEPTADO, PIPELINE, [], noSleep)).rejects.toThrow(
      /embudo 999.*esperado es 12309759/,
    );
    expect(patches(calls)).toHaveLength(0);
  });

  it("5b. Kommo devuelve otro lead → fail-closed", async () => {
    const calls = stubKommo([{ id: 111, pipeline_id: PIPELINE, status_id: 1 }]);
    await expect(aplicarEtapaLead(cfg, LEAD, [], STAGE_ACEPTADO, PIPELINE, [], noSleep)).rejects.toThrow(
      /lead distinto/,
    );
    expect(patches(calls)).toHaveLength(0);
  });

  it("6. ya está en la etapa objetivo → sin PATCH y etapa verificada", async () => {
    const calls = stubKommo([{ id: LEAD, pipeline_id: PIPELINE, status_id: STAGE_ACEPTADO }]);
    const r = await aplicarEtapaLead(cfg, LEAD, [], STAGE_ACEPTADO, PIPELINE, [], noSleep);
    expect(patches(calls)).toHaveLength(0);
    expect(gets(calls)).toHaveLength(1);
    expect(r).toEqual({ id: LEAD, pipelineId: PIPELINE, statusId: STAGE_ACEPTADO });
  });

  it("7. otra etapa del mismo pipeline → PATCH con pipeline_id + status_id", async () => {
    const calls = stubKommo([
      { id: LEAD, pipeline_id: PIPELINE, status_id: 42 },
      { id: LEAD, pipeline_id: PIPELINE, status_id: STAGE_ACEPTADO },
    ]);
    await aplicarEtapaLead(cfg, LEAD, [{ field_id: 7, value: "000402" }], STAGE_ACEPTADO, PIPELINE, [], noSleep);
    const body = patches(calls)[0].body;
    expect(body.pipeline_id).toBe(PIPELINE);
    expect(body.status_id).toBe(STAGE_ACEPTADO);
    expect(body.custom_fields_values).toEqual([{ field_id: 7, values: [{ value: "000402" }] }]);
  });

  it("8. verificación exitosa en el primer GET posterior", async () => {
    const calls = stubKommo([
      { id: LEAD, pipeline_id: PIPELINE, status_id: 1 },
      { id: LEAD, pipeline_id: PIPELINE, status_id: STAGE_ACEPTADO },
    ]);
    await aplicarEtapaLead(cfg, LEAD, [], STAGE_ACEPTADO, PIPELINE, [], noSleep);
    expect(gets(calls)).toHaveLength(2); // previo + 1 verificación
  });

  it("9. el primer GET no refleja el cambio y el segundo sí", async () => {
    const calls = stubKommo([
      { id: LEAD, pipeline_id: PIPELINE, status_id: 1 },
      { id: LEAD, pipeline_id: PIPELINE, status_id: 1 },
      { id: LEAD, pipeline_id: PIPELINE, status_id: STAGE_ACEPTADO },
    ]);
    const r = await aplicarEtapaLead(cfg, LEAD, [], STAGE_ACEPTADO, PIPELINE, [], noSleep);
    expect(r?.statusId).toBe(STAGE_ACEPTADO);
    expect(gets(calls)).toHaveLength(3);
  });

  it("10. solo el tercer GET refleja el cambio", async () => {
    const waits: number[] = [];
    const calls = stubKommo([
      { id: LEAD, pipeline_id: PIPELINE, status_id: 1 },
      { id: LEAD, pipeline_id: PIPELINE, status_id: 1 },
      { id: LEAD, pipeline_id: PIPELINE, status_id: 1 },
      { id: LEAD, pipeline_id: PIPELINE, status_id: STAGE_ACEPTADO },
    ]);
    const r = await aplicarEtapaLead(cfg, LEAD, [], STAGE_ACEPTADO, PIPELINE, [], {
      sleep: async (ms: number) => { waits.push(ms); },
    });
    expect(r?.statusId).toBe(STAGE_ACEPTADO);
    expect(gets(calls)).toHaveLength(4);
    expect(waits).toEqual(STAGE_VERIFY_DELAYS_MS.filter((d) => d > 0));
  });

  it("11. ninguno de los 3 GET refleja el cambio → fail-closed", async () => {
    const calls = stubKommo([{ id: LEAD, pipeline_id: PIPELINE, status_id: 1 }]);
    await expect(aplicarEtapaLead(cfg, LEAD, [], STAGE_ACEPTADO, PIPELINE, [], noSleep)).rejects.toThrow(
      /no quedó en la etapa esperada/,
    );
    expect(gets(calls)).toHaveLength(4); // previo + 3 verificaciones acotadas
  });

  it("12. la verificación comprueba status_id y pipeline_id", async () => {
    stubKommo([
      { id: LEAD, pipeline_id: PIPELINE, status_id: 1 },
      { id: LEAD, pipeline_id: 777, status_id: STAGE_ACEPTADO },
    ]);
    await expect(aplicarEtapaLead(cfg, LEAD, [], STAGE_ACEPTADO, PIPELINE, [], noSleep)).rejects.toThrow(
      /no quedó en la etapa esperada/,
    );
  });

  it("13. error HTTP al leer el lead previo → no se mueve a ciegas", async () => {
    const calls = stubKommo([{ __status: 500 }]);
    await expect(aplicarEtapaLead(cfg, LEAD, [], STAGE_ACEPTADO, PIPELINE, [], noSleep)).rejects.toBeTruthy();
    expect(patches(calls)).toHaveLength(0);
  });

  it("14. error HTTP del PATCH → se propaga", async () => {
    let g = 0;
    vi.stubGlobal("fetch", vi.fn(async (_url: string, init?: any) => {
      if ((init?.method ?? "GET") === "GET") {
        g++;
        return new Response(JSON.stringify({ id: LEAD, pipeline_id: PIPELINE, status_id: 1 }), { status: 200 });
      }
      return new Response(JSON.stringify({ detail: "bad" }), { status: 400 });
    }));
    await expect(aplicarEtapaLead(cfg, LEAD, [], STAGE_ACEPTADO, PIPELINE, [], noSleep)).rejects.toMatchObject({
      status: 400,
    });
    expect(g).toBe(1);
  });

  it("15. sin stageId no se ejecuta lógica de etapa (omisión actual)", async () => {
    const calls = stubKommo([{ id: LEAD, pipeline_id: PIPELINE, status_id: 1 }]);
    const r = await aplicarEtapaLead(cfg, LEAD, [], null, PIPELINE, [], noSleep);
    expect(r).toBeNull();
    expect(calls).toHaveLength(0);
  });

  it("15b. sin stageId pero con campos: solo se actualizan campos (best-effort)", async () => {
    const calls = stubKommo([{ id: LEAD, pipeline_id: PIPELINE, status_id: 1 }]);
    const w: string[] = [];
    await aplicarEtapaLead(cfg, LEAD, [{ field_id: 7, value: "X" }], null, PIPELINE, w, noSleep);
    expect(patches(calls)).toHaveLength(1);
    expect(patches(calls)[0].body.status_id).toBeUndefined();
    expect(w).toHaveLength(0);
  });
});
