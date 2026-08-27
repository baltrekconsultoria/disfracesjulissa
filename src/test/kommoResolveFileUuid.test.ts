import { afterEach, describe, expect, it, vi } from "vitest";
import {
  RESOLVE_FILE_UUID_DELAYS,
  resolveFileUuidByVersion,
} from "../../supabase/functions/_shared/kommo.ts";

const cfg = { subdomain: "demo", token: "TOKEN_TEST" };
const DRIVE = "https://drive.kommo.test";
const NAME = "contrato.pdf";

const json = (data: unknown) =>
  new Response(JSON.stringify(data), { status: 200, headers: { "Content-Type": "application/json" } });

const archivo = (versionUuid: string | null, uuid = "file-uuid-ok") => ({
  uuid,
  name: NAME,
  ...(versionUuid ? { version_uuid: versionUuid } : {}),
});

/** fetch simulado que devuelve listings según el intento (por orden de llamada). */
function mockListings(listings: any[][]) {
  let llamada = 0;
  const fetchMock = vi.fn(async (url: string) => {
    if (url.includes("/api/v4/account")) return json({ drive_url: DRIVE });
    if (url.includes("/v1.0/files")) {
      const files = listings[Math.min(llamada, listings.length - 1)] ?? [];
      llamada += 1;
      return json({ _embedded: { files } });
    }
    throw new Error(`URL inesperada en el mock: ${url}`);
  });
  return { fetchMock, llamadas: () => llamada };
}

const noSleep = () => {
  const sleepMock = vi.fn(async (_ms: number) => {});
  return sleepMock;
};

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("resolveFileUuidByVersion — política de retry", () => {
  it("los delays configurados son exactamente 0, 1000, 2000, 4000, 8000 (15 s acumulados)", () => {
    expect(RESOLVE_FILE_UUID_DELAYS).toEqual([0, 1000, 2000, 4000, 8000]);
    expect(RESOLVE_FILE_UUID_DELAYS.reduce((a, b) => a + b, 0)).toBe(15000);
  });

  it("resuelve en el primer intento si el archivo ya es visible", async () => {
    const { fetchMock, llamadas } = mockListings([[archivo("v-1")]]);
    vi.stubGlobal("fetch", fetchMock);
    const sleepMock = noSleep();

    const uuid = await resolveFileUuidByVersion(DRIVE, cfg as any, NAME, "v-1", sleepMock);

    expect(uuid).toBe("file-uuid-ok");
    expect(llamadas()).toBe(1);
    expect(sleepMock).not.toHaveBeenCalled(); // delay del intento 1 es 0 ms
  });

  it("resuelve en el intento 3 cuando el archivo aparece tarde", async () => {
    const { fetchMock, llamadas } = mockListings([[], [], [archivo("v-1")]]);
    vi.stubGlobal("fetch", fetchMock);
    const sleepMock = noSleep();

    const uuid = await resolveFileUuidByVersion(DRIVE, cfg as any, NAME, "v-1", sleepMock);

    expect(uuid).toBe("file-uuid-ok");
    expect(llamadas()).toBe(3);
    expect(sleepMock.mock.calls.map((c) => c[0])).toEqual([1000, 2000]);
  });

  it("NO acepta un archivo con el mismo nombre pero version_uuid distinto", async () => {
    const { fetchMock, llamadas } = mockListings([[archivo("otra-version")]]);
    vi.stubGlobal("fetch", fetchMock);
    const sleepMock = noSleep();

    await expect(
      resolveFileUuidByVersion(DRIVE, cfg as any, NAME, "v-1", sleepMock),
    ).rejects.toMatchObject({ retryable: true });
    // agotó los 5 intentos sin aceptar el candidato equivocado
    expect(llamadas()).toBe(5);
  });

  it("lanza KommoError reintentable si el version_uuid nunca aparece en los 5 intentos", async () => {
    const { fetchMock, llamadas } = mockListings([[], [], [], [], []]);
    vi.stubGlobal("fetch", fetchMock);
    const sleepMock = noSleep();

    await expect(
      resolveFileUuidByVersion(DRIVE, cfg as any, NAME, "v-1", sleepMock),
    ).rejects.toMatchObject({ retryable: true });
    expect(llamadas()).toBe(5);
    expect(sleepMock.mock.calls.map((c) => c[0])).toEqual([1000, 2000, 4000, 8000]);
  });

  it("ejecuta la secuencia completa de delays 0/1000/2000/4000/8000 sin dormir realmente", async () => {
    const { fetchMock } = mockListings([[], [], [], [], [archivo("v-1")]]);
    vi.stubGlobal("fetch", fetchMock);
    const sleepMock = noSleep();

    const uuid = await resolveFileUuidByVersion(DRIVE, cfg as any, NAME, "v-1", sleepMock);

    expect(uuid).toBe("file-uuid-ok");
    // intento 1 no duerme (0 ms); los intentos 2..5 duermen 1000/2000/4000/8000
    expect(sleepMock.mock.calls.map((c) => c[0])).toEqual([1000, 2000, 4000, 8000]);
  });
});

describe("resolveFileUuidByVersion — resolución por version_uuid (nombre solo diagnóstico)", () => {
  const otro = (versionUuid: string | null, uuid: string, name: string) => ({
    uuid,
    name,
    ...(versionUuid ? { version_uuid: versionUuid } : {}),
  });

  it("nombre distinto + version_uuid exacto → resuelve", async () => {
    const { fetchMock } = mockListings([[otro("v-target", "uuid-a", "OTRO.pdf")]]);
    vi.stubGlobal("fetch", fetchMock);
    await expect(
      resolveFileUuidByVersion(DRIVE, cfg as any, NAME, "v-target", noSleep()),
    ).resolves.toBe("uuid-a");
  });

  it("nombre exacto + version_uuid exacto → resuelve", async () => {
    const { fetchMock } = mockListings([[archivo("v-target", "uuid-b")]]);
    vi.stubGlobal("fetch", fetchMock);
    await expect(
      resolveFileUuidByVersion(DRIVE, cfg as any, NAME, "v-target", noSleep()),
    ).resolves.toBe("uuid-b");
  });

  it("nombre exacto pero version_uuid diferente → no acepta y agota retries", async () => {
    const { fetchMock, llamadas } = mockListings([[archivo("v-otra", "uuid-c")]]);
    vi.stubGlobal("fetch", fetchMock);
    await expect(
      resolveFileUuidByVersion(DRIVE, cfg as any, NAME, "v-target", noSleep()),
    ).rejects.toMatchObject({ retryable: true });
    expect(llamadas()).toBe(RESOLVE_FILE_UUID_DELAYS.length);
  });

  it("3 archivos sin nombre exacto, uno con el version_uuid objetivo → resuelve ese", async () => {
    const { fetchMock } = mockListings([[
      otro("v-1", "uuid-1", "A.pdf"),
      otro("v-target", "uuid-2", "B.pdf"),
      otro("v-3", "uuid-3", "C.pdf"),
    ]]);
    vi.stubGlobal("fetch", fetchMock);
    await expect(
      resolveFileUuidByVersion(DRIVE, cfg as any, NAME, "v-target", noSleep()),
    ).resolves.toBe("uuid-2");
  });

  it("3 archivos y ninguno con el version_uuid objetivo → KommoError reintentable tras agotar retries", async () => {
    const { fetchMock, llamadas } = mockListings([[
      otro("v-1", "uuid-1", "A.pdf"),
      otro("v-2", "uuid-2", "B.pdf"),
      otro("v-3", "uuid-3", NAME),
    ]]);
    vi.stubGlobal("fetch", fetchMock);
    await expect(
      resolveFileUuidByVersion(DRIVE, cfg as any, NAME, "v-target", noSleep()),
    ).rejects.toMatchObject({ retryable: true });
    expect(llamadas()).toBe(RESOLVE_FILE_UUID_DELAYS.length);
  });

  it("dos archivos con el mismo version_uuid objetivo → fail-closed, no elige arbitrariamente", async () => {
    const { fetchMock, llamadas } = mockListings([[
      otro("v-target", "uuid-1", "A.pdf"),
      otro("v-target", "uuid-2", NAME),
    ]]);
    vi.stubGlobal("fetch", fetchMock);
    await expect(
      resolveFileUuidByVersion(DRIVE, cfg as any, NAME, "v-target", noSleep()),
    ).rejects.toMatchObject({ retryable: true });
    expect(llamadas()).toBe(1); // aborta de inmediato, sin seguir intentando
  });

  it("version_uuid coincide pero falta uuid/file_uuid → error controlado sin resolver", async () => {
    const { fetchMock } = mockListings([[{ name: NAME, version_uuid: "v-target" }]]);
    vi.stubGlobal("fetch", fetchMock);
    await expect(
      resolveFileUuidByVersion(DRIVE, cfg as any, NAME, "v-target", noSleep()),
    ).rejects.toMatchObject({ retryable: true });
  });
});
