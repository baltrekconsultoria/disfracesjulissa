import { afterEach, describe, expect, it, vi } from "vitest";
import {
  RESOLVE_FILE_UUID_DELAYS,
  resolveFileUuidByVersion,
  versionsFromListing,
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
    if (url.includes("/versions")) return json({ _embedded: { versions: [] } });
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

describe("resolveFileUuidByVersion — estrategia por tamaño + extensión", () => {
  const SIZE = 606566;
  /** Captura las URLs consultadas y devuelve listings por intento. */
  function mockUrls(listings: any[][]) {
    const urls: string[] = [];
    let llamada = 0;
    const fetchMock = vi.fn(async (url: string) => {
      if (url.includes("/api/v4/account")) return json({ drive_url: DRIVE });
      if (url.includes("/v1.0/files")) {
        urls.push(url);
        const files = listings[Math.min(llamada, listings.length - 1)] ?? [];
        llamada += 1;
        return json({ _embedded: { files } });
      }
      throw new Error(`URL inesperada: ${url}`);
    });
    return { fetchMock, urls };
  }
  const f = (versionUuid: string, uuid: string, name = NAME, size = SIZE) => ({
    uuid,
    name,
    size,
    version_uuid: versionUuid,
  });

  it("1. con fileSize usa size[from]=size[to] exacto y NO filter[name]", async () => {
    const { fetchMock, urls } = mockUrls([[f("v-1", "uuid-1")]]);
    vi.stubGlobal("fetch", fetchMock);
    await expect(
      resolveFileUuidByVersion(DRIVE, cfg as any, NAME, "v-1", noSleep(), SIZE),
    ).resolves.toBe("uuid-1");
    const q = decodeURIComponent(urls[0]);
    expect(q).toContain("filter[size][unit]=1");
    expect(q).toContain(`filter[size][from]=${SIZE}`);
    expect(q).toContain(`filter[size][to]=${SIZE}`);
    expect(q).not.toContain("filter[name]");
  });

  it("2. envía la extensión pdf", async () => {
    const { fetchMock, urls } = mockUrls([[f("v-1", "uuid-1")]]);
    vi.stubGlobal("fetch", fetchMock);
    await resolveFileUuidByVersion(DRIVE, cfg as any, NAME, "v-1", noSleep(), SIZE);
    expect(decodeURIComponent(urls[0])).toContain("filter[extensions][]=pdf");
  });

  it("3. tres archivos del mismo tamaño, solo uno con el version_uuid objetivo", async () => {
    const { fetchMock } = mockUrls([[
      f("v-a", "uuid-a", "A.pdf"),
      f("v-target", "uuid-b", "B.pdf"),
      f("v-c", "uuid-c", "C.pdf"),
    ]]);
    vi.stubGlobal("fetch", fetchMock);
    await expect(
      resolveFileUuidByVersion(DRIVE, cfg as any, NAME, "v-target", noSleep(), SIZE),
    ).resolves.toBe("uuid-b");
  });

  it("4. nombre distinto pero tamaño y version_uuid correctos → resuelve", async () => {
    const { fetchMock } = mockUrls([[f("v-target", "uuid-x", "OTRO-NOMBRE.pdf")]]);
    vi.stubGlobal("fetch", fetchMock);
    await expect(
      resolveFileUuidByVersion(DRIVE, cfg as any, NAME, "v-target", noSleep(), SIZE),
    ).resolves.toBe("uuid-x");
  });

  it("5. tamaño correcto pero version_uuid incorrecto → no acepta", async () => {
    const { fetchMock } = mockUrls([[f("v-otra", "uuid-y")]]);
    vi.stubGlobal("fetch", fetchMock);
    await expect(
      resolveFileUuidByVersion(DRIVE, cfg as any, NAME, "v-target", noSleep(), SIZE),
    ).rejects.toMatchObject({ retryable: true });
  });

  it("6. ningún version_uuid objetivo → agota retries con KommoError reintentable", async () => {
    const { fetchMock, urls } = mockUrls([[], [], [], [], []]);
    vi.stubGlobal("fetch", fetchMock);
    await expect(
      resolveFileUuidByVersion(DRIVE, cfg as any, NAME, "v-target", noSleep(), SIZE),
    ).rejects.toMatchObject({ retryable: true });
    expect(urls).toHaveLength(RESOLVE_FILE_UUID_DELAYS.length);
  });

  it("7. dos matches por version_uuid → fail-closed inmediato", async () => {
    const { fetchMock, urls } = mockUrls([[
      f("v-target", "uuid-1", "A.pdf"),
      f("v-target", "uuid-2", "B.pdf"),
    ]]);
    vi.stubGlobal("fetch", fetchMock);
    await expect(
      resolveFileUuidByVersion(DRIVE, cfg as any, NAME, "v-target", noSleep(), SIZE),
    ).rejects.toMatchObject({ retryable: true });
    expect(urls).toHaveLength(1);
  });

  it("8. sin fileSize mantiene el fallback por filter[name]", async () => {
    const { fetchMock, urls } = mockUrls([[f("v-1", "uuid-1")]]);
    vi.stubGlobal("fetch", fetchMock);
    await expect(
      resolveFileUuidByVersion(DRIVE, cfg as any, NAME, "v-1", noSleep()),
    ).resolves.toBe("uuid-1");
    const q = decodeURIComponent(urls[0]);
    expect(q).toContain("filter[name]=");
    expect(q).not.toContain("filter[size]");
  });

  it("fileSize inválido (0 o no entero) cae al fallback por nombre", async () => {
    const { fetchMock, urls } = mockUrls([[f("v-1", "uuid-1")], [f("v-1", "uuid-1")]]);
    vi.stubGlobal("fetch", fetchMock);
    await resolveFileUuidByVersion(DRIVE, cfg as any, NAME, "v-1", noSleep(), 0);
    await resolveFileUuidByVersion(DRIVE, cfg as any, NAME, "v-1", noSleep(), 1.5);
    expect(decodeURIComponent(urls[0])).toContain("filter[name]=");
    expect(decodeURIComponent(urls[1])).toContain("filter[name]=");
  });
});

// ==========================================================================
// Resolución por endpoint oficial de versiones: GET /v1.0/files/{uuid}/versions
// ==========================================================================
describe("resolveFileUuidByVersion — endpoint de versiones", () => {
  /**
   * Mock: listing fijo de archivos + respuestas de /versions por file_uuid.
   * versionsByFile[uuid] puede ser cualquier forma (array plano, HAL, objeto).
   */
  function mockVersions(files: any[], versionsByFile: Record<string, any>) {
    const versionsCalls: string[] = [];
    let listings = 0;
    const fetchMock = vi.fn(async (url: string) => {
      const m = url.match(/\/v1\.0\/files\/([^/]+)\/versions/);
      if (m) {
        versionsCalls.push(m[1]);
        const payload = versionsByFile[m[1]];
        if (payload === undefined) return new Response("no encontrado", { status: 404 });
        return json(payload);
      }
      if (url.includes("/v1.0/files")) { listings += 1; return json({ _embedded: { files } }); }
      throw new Error(`URL inesperada en el mock: ${url}`);
    });
    return { fetchMock, versionsCalls, listings: () => listings };
  }

  const f = (uuid: string, name = "otro-nombre.pdf") => ({ uuid, name, size: 606566 });

  it("1. match directo por version_uuid resuelve sin consultar /versions", async () => {
    const { fetchMock, versionsCalls } = mockVersions(
      [{ uuid: "file-A", name: NAME, version_uuid: "v-target" }],
      {},
    );
    vi.stubGlobal("fetch", fetchMock);
    const uuid = await resolveFileUuidByVersion(DRIVE, cfg as any, NAME, "v-target", noSleep());
    expect(uuid).toBe("file-A");
    expect(versionsCalls).toEqual([]);
  });

  it("2. 3 candidatos, la versión objetivo está en el primero", async () => {
    const { fetchMock, versionsCalls } = mockVersions(
      [f("file-A"), f("file-B"), f("file-C")],
      {
        "file-A": [{ uuid: "v-target", file_uuid: "file-A" }],
        "file-B": [{ uuid: "v-otra" }],
        "file-C": [{ uuid: "v-otra2" }],
      },
    );
    vi.stubGlobal("fetch", fetchMock);
    const uuid = await resolveFileUuidByVersion(DRIVE, cfg as any, NAME, "v-target", noSleep());
    expect(uuid).toBe("file-A");
    expect(versionsCalls).toEqual(["file-A", "file-B", "file-C"]);
  });

  it("3. la versión objetivo está solo en el segundo candidato", async () => {
    const { fetchMock } = mockVersions(
      [f("file-A"), f("file-B"), f("file-C")],
      {
        "file-A": [{ uuid: "v-1" }],
        "file-B": [{ uuid: "v-target", file_uuid: "file-B" }],
        "file-C": [{ uuid: "v-3" }],
      },
    );
    vi.stubGlobal("fetch", fetchMock);
    const uuid = await resolveFileUuidByVersion(DRIVE, cfg as any, NAME, "v-target", noSleep());
    expect(uuid).toBe("file-B");
  });

  it("4. el nombre distinto no afecta a la resolución", async () => {
    const { fetchMock } = mockVersions(
      [f("file-X", "NADA-QUE-VER.pdf")],
      { "file-X": [{ uuid: "v-target" }] },
    );
    vi.stubGlobal("fetch", fetchMock);
    const uuid = await resolveFileUuidByVersion(DRIVE, cfg as any, NAME, "v-target", noSleep());
    expect(uuid).toBe("file-X");
  });

  it("5. ningún candidato contiene la versión objetivo: agota retries con KommoError retryable", async () => {
    const { fetchMock } = mockVersions(
      [f("file-A"), f("file-B")],
      { "file-A": [{ uuid: "v-1" }], "file-B": [{ uuid: "v-2" }] },
    );
    vi.stubGlobal("fetch", fetchMock);
    const sleepMock = noSleep();
    await expect(
      resolveFileUuidByVersion(DRIVE, cfg as any, NAME, "v-target", sleepMock),
    ).rejects.toMatchObject({ name: "KommoError", retryable: true });
    expect(sleepMock).toHaveBeenCalledTimes(RESOLVE_FILE_UUID_DELAYS.length - 1);
  });

  it("6. dos candidatos declaran la misma versión objetivo: fail-closed", async () => {
    const { fetchMock } = mockVersions(
      [f("file-A"), f("file-B")],
      { "file-A": [{ uuid: "v-target" }], "file-B": [{ uuid: "v-target" }] },
    );
    vi.stubGlobal("fetch", fetchMock);
    await expect(
      resolveFileUuidByVersion(DRIVE, cfg as any, NAME, "v-target", noSleep()),
    ).rejects.toThrow(/Ambigüedad/);
  });

  it("7. version.file_uuid no coincide con el candidato: fail-closed", async () => {
    const { fetchMock } = mockVersions(
      [f("file-A")],
      { "file-A": [{ uuid: "v-target", file_uuid: "file-OTRO" }] },
    );
    vi.stubGlobal("fetch", fetchMock);
    await expect(
      resolveFileUuidByVersion(DRIVE, cfg as any, NAME, "v-target", noSleep()),
    ).rejects.toThrow(/Inconsistencia/);
  });

  it("8. candidato sin uuid/file_uuid no rompe a los candidatos válidos", async () => {
    const { fetchMock, versionsCalls } = mockVersions(
      [{ name: "sin-uuid.pdf", size: 606566 }, f("file-B")],
      { "file-B": [{ uuid: "v-target" }] },
    );
    vi.stubGlobal("fetch", fetchMock);
    const uuid = await resolveFileUuidByVersion(DRIVE, cfg as any, NAME, "v-target", noSleep());
    expect(uuid).toBe("file-B");
    expect(versionsCalls).toEqual(["file-B"]);
  });

  it("9. respuesta de versiones como array plano", async () => {
    const { fetchMock } = mockVersions([f("file-A")], { "file-A": [{ uuid: "v-target" }] });
    vi.stubGlobal("fetch", fetchMock);
    expect(await resolveFileUuidByVersion(DRIVE, cfg as any, NAME, "v-target", noSleep())).toBe("file-A");
  });

  it("10. respuesta con _embedded.versions", async () => {
    const { fetchMock } = mockVersions([f("file-A")], {
      "file-A": { _embedded: { versions: [{ uuid: "v-target" }] } },
    });
    vi.stubGlobal("fetch", fetchMock);
    expect(await resolveFileUuidByVersion(DRIVE, cfg as any, NAME, "v-target", noSleep())).toBe("file-A");
  });

  it("11. respuesta con versions", async () => {
    const { fetchMock } = mockVersions([f("file-A")], {
      "file-A": { versions: [{ uuid: "v-target" }] },
    });
    vi.stubGlobal("fetch", fetchMock);
    expect(await resolveFileUuidByVersion(DRIVE, cfg as any, NAME, "v-target", noSleep())).toBe("file-A");
  });

  it("11b. objeto único de versión solo se acepta si expone uuid/file_uuid", async () => {
    expect(versionsFromListing({ uuid: "v-target" })).toHaveLength(1);
    expect(versionsFromListing({ algo: 1 })).toEqual([]);
    expect(versionsFromListing(null)).toEqual([]);
  });

  it("un 403 en /versions no se oculta", async () => {
    const files = [f("file-A")];
    const fetchMock = vi.fn(async (url: string) => {
      if (url.includes("/versions")) return new Response("denegado", { status: 403 });
      if (url.includes("/v1.0/files")) return json({ _embedded: { files } });
      throw new Error("URL inesperada");
    });
    vi.stubGlobal("fetch", fetchMock);
    await expect(
      resolveFileUuidByVersion(DRIVE, cfg as any, NAME, "v-target", noSleep()),
    ).rejects.toMatchObject({ status: 403, retryable: false });
  });
});
