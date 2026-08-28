import { afterEach, describe, expect, it, vi } from "vitest";
import {
  classifyLegacyCheckpoint,
  parseDriveFile,
  resolveVersionUuidByFile,
} from "../../supabase/functions/_shared/kommo.ts";

const cfg = { subdomain: "demo", token: "TOKEN_TEST" } as any;
const DRIVE = "https://drive.kommo.test";
const FILE = "0e31a79a-225e-43bb-99c8-d58424b5c468";
const VERSION = "bfad9fb3-557b-4309-add0-43e4652c90a9";

/** fetch simulado para GET /v1.0/files/{uuid}. Nunca sale a red. */
function stubFile(status: number, body: unknown) {
  const calls: string[] = [];
  const fetchMock = vi.fn(async (url: string) => {
    calls.push(url);
    return new Response(JSON.stringify(body), {
      status,
      headers: { "Content-Type": "application/json" },
    });
  });
  vi.stubGlobal("fetch", fetchMock);
  return calls;
}

afterEach(() => vi.unstubAllGlobals());

describe("resolveVersionUuidByFile — resolución directa del version_uuid", () => {
  it("obtiene el version_uuid del objeto de archivo con un único GET", async () => {
    const calls = stubFile(200, { uuid: FILE, version_uuid: VERSION, size: 606566, name: "Contrato" });

    const v = await resolveVersionUuidByFile(DRIVE, cfg, FILE, 606566);

    expect(v).toBe(VERSION);
    expect(calls).toEqual([`${DRIVE}/v1.0/files/${FILE}`]);
    expect(calls[0]).not.toContain("filter[");
  });

  it("8. response.uuid distinto del solicitado → fail-closed no reintentable", async () => {
    stubFile(200, { uuid: "otro-uuid", version_uuid: VERSION });
    await expect(resolveVersionUuidByFile(DRIVE, cfg, FILE)).rejects.toMatchObject({
      name: "KommoError",
      retryable: false,
    });
  });

  it("9. tamaño distinto al PDF → fail-closed", async () => {
    stubFile(200, { uuid: FILE, version_uuid: VERSION, size: 999 });
    await expect(resolveVersionUuidByFile(DRIVE, cfg, FILE, 606566)).rejects.toMatchObject({
      retryable: false,
    });
  });

  it("sin size en la respuesta no se bloquea", async () => {
    stubFile(200, { uuid: FILE, version_uuid: VERSION });
    expect(await resolveVersionUuidByFile(DRIVE, cfg, FILE, 606566)).toBe(VERSION);
  });

  it("sin version_uuid → error reintentable", async () => {
    stubFile(200, { uuid: FILE });
    await expect(resolveVersionUuidByFile(DRIVE, cfg, FILE)).rejects.toMatchObject({ retryable: true });
  });

  it("10. 401 y 403 se propagan sin ocultarse", async () => {
    stubFile(401, { detail: "unauthorized" });
    await expect(resolveVersionUuidByFile(DRIVE, cfg, FILE)).rejects.toMatchObject({ status: 401 });

    stubFile(403, { detail: "forbidden" });
    await expect(resolveVersionUuidByFile(DRIVE, cfg, FILE)).rejects.toMatchObject({ status: 403 });
  });
});

describe("classifyLegacyCheckpoint — checkpoints mal etiquetados", () => {
  it("200 con uuid coincidente → era un file_uuid; devuelve el version_uuid real", async () => {
    stubFile(200, { uuid: FILE, version_uuid: VERSION, size: 606566 });
    expect(await classifyLegacyCheckpoint(DRIVE, cfg, FILE)).toEqual({
      fileUuid: FILE,
      versionUuid: VERSION,
    });
  });

  it("404 → no es un archivo (versión real legacy)", async () => {
    stubFile(404, { detail: "not found" });
    expect(await classifyLegacyCheckpoint(DRIVE, cfg, VERSION)).toBeNull();
  });

  it("otros errores HTTP se propagan (nunca conversión silenciosa)", async () => {
    stubFile(500, { detail: "boom" });
    await expect(classifyLegacyCheckpoint(DRIVE, cfg, FILE)).rejects.toMatchObject({ status: 500 });
  });

  it("200 con uuid distinto → no se clasifica como legacy", async () => {
    stubFile(200, { uuid: "otro", version_uuid: VERSION });
    expect(await classifyLegacyCheckpoint(DRIVE, cfg, FILE)).toBeNull();
  });
});

describe("parseDriveFile", () => {
  it("normaliza uuid, version_uuid, size y name", () => {
    expect(parseDriveFile({ uuid: FILE, version_uuid: VERSION, size: 10, name: "x" })).toEqual({
      uuid: FILE,
      versionUuid: VERSION,
      size: 10,
      name: "x",
    });
    expect(parseDriveFile({})).toEqual({ uuid: "", versionUuid: null, size: null, name: null });
  });
});
