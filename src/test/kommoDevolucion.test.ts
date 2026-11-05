import { afterEach, describe, expect, it, vi } from "vitest";
const { confirmarEtapaDevolucion, DevolucionStageError, parseDevolucionControl } = await import("../../supabase/functions/_shared/devolucion-kommo.ts");
const cfg = { subdomain: "demo", token: "test" } as any;
const PIPELINE = 12309759;
const ORIGEN_PERMITIDO = 95238179;
const DEVOLUCION = 95238183;
afterEach(() => vi.unstubAllGlobals());

describe("procesador de devolución Kommo", () => {
  it("PASS: si el Lead ya está en etapa 11 confirma sin PATCH y no afirma agradecimiento", async () => {
    const fetch = vi.fn(async () => new Response(JSON.stringify({ id: 22, pipeline_id: PIPELINE, status_id: DEVOLUCION }), { status: 200 }));
    vi.stubGlobal("fetch", fetch);
    await expect(confirmarEtapaDevolucion(cfg, 22, { pipelineId: PIPELINE, stageId: DEVOLUCION, sourceStageIds: [ORIGEN_PERMITIDO] })).resolves.toBe("etapa_confirmada_previa");
    expect(fetch).toHaveBeenCalledTimes(1);
  });
  it("PASS: error de PATCH relee y confirma; no repite PATCH", async () => {
    let calls = 0;
    const fetch = vi.fn(async (_url: string, init?: any) => {
      calls++;
      if ((init?.method ?? "GET") === "GET") return new Response(JSON.stringify({ id: 22, pipeline_id: PIPELINE, status_id: calls === 1 ? ORIGEN_PERMITIDO : DEVOLUCION }), { status: 200 });
      return new Response("bad", { status: 500 });
    });
    vi.stubGlobal("fetch", fetch);
    await expect(confirmarEtapaDevolucion(cfg, 22, { pipelineId: PIPELINE, stageId: DEVOLUCION, sourceStageIds: [ORIGEN_PERMITIDO] })).resolves.toBe("etapa_confirmada_post_patch");
    expect(fetch.mock.calls.filter((x) => x[1]?.method === "PATCH")).toHaveLength(1);
  });
  it("FAIL confirmado: un 4xx con etapa aún distinta permite compensar el checkbox", async () => {
    let gets = 0;
    vi.stubGlobal("fetch", vi.fn(async (_url: string, init?: any) => {
      if ((init?.method ?? "GET") === "PATCH") return new Response("rejected", { status: 400 });
      gets++;
      return new Response(JSON.stringify({ id: 22, pipeline_id: PIPELINE, status_id: ORIGEN_PERMITIDO }), { status: 200 });
    }));
    await expect(confirmarEtapaDevolucion(cfg, 22, { pipelineId: PIPELINE, stageId: DEVOLUCION, sourceStageIds: [ORIGEN_PERMITIDO] })).rejects.toMatchObject({ code: "LEAD_STAGE_PATCH_REJECTED", patch: "confirmed_failed" } satisfies Partial<InstanceType<typeof DevolucionStageError>>);
    expect(gets).toBe(2);
  });
  it("FAIL cerrado: control ausente, inválido o apagado no habilita procesamiento", () => {
    expect(parseDevolucionControl(null).enabled).toBe(false);
    expect(parseDevolucionControl('{"habilitado":true}').stageId).toBeNull();
    expect(parseDevolucionControl('{"habilitado":false,"stage_id":11}').enabled).toBe(false);
    expect(parseDevolucionControl('{"habilitado":true,"cutoff_recepcion_final":"2026-11-01","pipeline_id":7,"stage_id":11}').cutoff).toBeNull();
  });
  it("acepta el JSONB ya deserializado que devuelve Supabase", () => {
    expect(parseDevolucionControl({ habilitado: true, cutoff_recepcion_final: "2026-11-01T00:00:00Z", pipeline_id: PIPELINE, stage_id: DEVOLUCION, stage_ids_origen_permitidos: [ORIGEN_PERMITIDO, ORIGEN_PERMITIDO], agradecimiento_field_id: 3914317 })).toEqual({ enabled: true, cutoff: "2026-11-01T00:00:00Z", pipelineId: PIPELINE, stageId: DEVOLUCION, sourceStageIds: [ORIGEN_PERMITIDO], agradecimientoFieldId: 3914317 });
  });
  it("persiste fencing antes del único PATCH", async () => {
    const order: string[] = [];
    vi.stubGlobal("fetch", vi.fn(async (_url: string, init?: any) => {
      order.push((init?.method ?? "GET").toUpperCase());
      const status = init?.method === "PATCH" ? DEVOLUCION : order.length === 1 ? ORIGEN_PERMITIDO : DEVOLUCION;
      return new Response(JSON.stringify({ id: 22, pipeline_id: PIPELINE, status_id: status }), { status: 200 });
    }));
    await confirmarEtapaDevolucion(cfg, 22, { pipelineId: PIPELINE, stageId: DEVOLUCION, sourceStageIds: [ORIGEN_PERMITIDO] }, async () => { order.push("FENCE"); });
    expect(order).toEqual(["GET", "FENCE", "PATCH", "GET"]);
  });
  it("FAIL cerrado: etapa posterior o desconocida no prepara checkbox ni hace PATCH", async () => {
    for (const statusId of [95236771, 95238187, 142, 143, 999]) {
      const fetch = vi.fn(async () => new Response(JSON.stringify({ id: 22, pipeline_id: PIPELINE, status_id: statusId }), { status: 200 }));
      vi.stubGlobal("fetch", fetch);
      await expect(confirmarEtapaDevolucion(cfg, 22, { pipelineId: PIPELINE, stageId: DEVOLUCION, sourceStageIds: [ORIGEN_PERMITIDO] })).rejects.toMatchObject({ code: "LEAD_STAGE_SOURCE_NOT_ALLOWED", patch: "not_attempted" });
      expect(fetch).toHaveBeenCalledTimes(1);
    }
  });
});
