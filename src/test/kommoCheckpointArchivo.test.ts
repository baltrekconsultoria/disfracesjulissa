import { readFileSync } from "node:fs";
import path from "node:path";
import { beforeEach, describe, expect, it, vi } from "vitest";

/** Mock del cliente Kommo: nunca sale a red. */
const uploadFileVersion = vi.fn();
const resolveVersionUuidByFile = vi.fn();
const classifyLegacyCheckpoint = vi.fn();
const resolveFileUuidByVersion = vi.fn();
const getDriveUrl = vi.fn(async () => "https://drive.kommo.test");

vi.mock("../../supabase/functions/_shared/kommo.ts", async (importOriginal) => {
  const real = await importOriginal<typeof import("../../supabase/functions/_shared/kommo.ts")>();
  return {
    ...real,
    uploadFileVersion: (...a: any[]) => uploadFileVersion(...(a as [])),
    resolveVersionUuidByFile: (...a: any[]) => resolveVersionUuidByFile(...(a as [])),
    classifyLegacyCheckpoint: (...a: any[]) => classifyLegacyCheckpoint(...(a as [])),
    resolveFileUuidByVersion: (...a: any[]) => resolveFileUuidByVersion(...(a as [])),
    getDriveUrl: (...a: any[]) => getDriveUrl(...(a as [])),
  };
});


const { resolverArchivoEnvio, marcarError } = await import(
  "../../supabase/functions/_shared/envio-cola.ts"
);
const { KommoError, versionUuidsOf, describeListing } = await import(
  "../../supabase/functions/_shared/kommo.ts"
);

const cfg = { subdomain: "demo", token: "TOKEN_TEST" } as any;
const NAME = "Contrato-000402-ACEPTADO.pdf";

interface Update { patch: Record<string, unknown>; id: string }

/** Admin simulado: registra los UPDATE y permite forzar fallos. */
function mockAdmin(opts: { updateError?: string | null; downloadError?: string } = {}) {
  const updates: Update[] = [];
  const downloads: string[] = [];
  const admin = {
    from: () => ({
      update: (patch: Record<string, unknown>) => ({
        eq: async (_col: string, id: string) => {
          updates.push({ patch, id });
          return { error: opts.updateError ? { message: opts.updateError } : null };
        },
      }),
    }),
    storage: {
      from: () => ({
        download: async (p: string) => {
          downloads.push(p);
          if (opts.downloadError) return { data: null, error: { message: opts.downloadError } };
          return { data: { arrayBuffer: async () => new Uint8Array([1, 2, 3]).buffer }, error: null };
        },
      }),
    },
  };
  return { admin, updates, downloads };
}

const envioBase = {
  id: "envio-1",
  pdf_path: "000402/ACEPTADO.pdf",
  kommo_version_uuid: null as string | null,
  kommo_file_uuid: null as string | null,
};

beforeEach(() => {
  uploadFileVersion.mockReset();
  resolveVersionUuidByFile.mockReset();
  classifyLegacyCheckpoint.mockReset();
  resolveFileUuidByVersion.mockReset();
  getDriveUrl.mockClear();
});

describe("resolverArchivoEnvio — upload nuevo (semántica corregida)", () => {
  it("1. el uuid final del upload se interpreta como FILE_UUID", async () => {
    const { admin } = mockAdmin();
    uploadFileVersion.mockResolvedValue({ driveUrl: "https://drive.kommo.test", fileUuid: "file-1" });
    resolveVersionUuidByFile.mockResolvedValue("ver-1");

    const file = await resolverArchivoEnvio(admin, cfg, { ...envioBase }, NAME);

    expect(file).toEqual({ uuid: "file-1", versionUuid: "ver-1" });
  });

  it("2. el version_uuid se obtiene con GET /files/{file_uuid} y el tamaño real", async () => {
    const { admin } = mockAdmin();
    uploadFileVersion.mockResolvedValue({ driveUrl: "https://drive.kommo.test", fileUuid: "file-2" });
    resolveVersionUuidByFile.mockResolvedValue("ver-2");

    await resolverArchivoEnvio(admin, cfg, { ...envioBase }, NAME);

    expect(resolveVersionUuidByFile).toHaveBeenCalledWith(
      "https://drive.kommo.test",
      cfg,
      "file-2",
      3, // Uint8Array([1,2,3]).byteLength
    );
  });

  it("3. ambos checkpoints se persisten ANTES del attach, en un único UPDATE", async () => {
    const { admin, updates } = mockAdmin();
    const orden: string[] = [];
    uploadFileVersion.mockImplementation(async () => {
      orden.push("upload");
      return { driveUrl: "https://drive.kommo.test", fileUuid: "file-3" };
    });
    resolveVersionUuidByFile.mockImplementation(async () => {
      orden.push(`resolver(updates=${updates.length})`);
      return "ver-3";
    });

    await resolverArchivoEnvio(admin, cfg, { ...envioBase }, NAME);

    expect(orden).toEqual(["upload", "resolver(updates=0)"]);
    expect(updates).toEqual([
      { id: "envio-1", patch: { kommo_file_uuid: "file-3", kommo_version_uuid: "ver-3" } },
    ]);
  });

  it("4. el camino nuevo NO usa búsqueda por nombre/tamaño", async () => {
    const { admin } = mockAdmin();
    uploadFileVersion.mockResolvedValue({ driveUrl: "https://drive.kommo.test", fileUuid: "file-4" });
    resolveVersionUuidByFile.mockResolvedValue("ver-4");

    await resolverArchivoEnvio(admin, cfg, { ...envioBase }, NAME);

    expect(resolveFileUuidByVersion).not.toHaveBeenCalled();
    expect(classifyLegacyCheckpoint).not.toHaveBeenCalled();
  });

  it("5. kommo_file_uuid ya existente: ni upload ni consultas", async () => {
    const { admin, updates } = mockAdmin();

    const file = await resolverArchivoEnvio(
      admin,
      cfg,
      { ...envioBase, kommo_version_uuid: "ver-5", kommo_file_uuid: "file-5" },
      NAME,
    );

    expect(uploadFileVersion).not.toHaveBeenCalled();
    expect(resolveVersionUuidByFile).not.toHaveBeenCalled();
    expect(resolveFileUuidByVersion).not.toHaveBeenCalled();
    expect(updates).toHaveLength(0);
    expect(file).toEqual({ uuid: "file-5", versionUuid: "ver-5" });
  });

  it("fail-closed: si el UPDATE del checkpoint falla, no se continúa", async () => {
    const { admin } = mockAdmin({ updateError: "db caida" });
    uploadFileVersion.mockResolvedValue({ driveUrl: "https://drive.kommo.test", fileUuid: "file-7" });
    resolveVersionUuidByFile.mockResolvedValue("ver-7");

    await expect(resolverArchivoEnvio(admin, cfg, { ...envioBase }, NAME)).rejects.toMatchObject({
      name: "KommoError",
      retryable: true,
    });
  });

  it("si el resolver del version_uuid falla, el error se propaga sin reupload posterior", async () => {
    const { admin, updates } = mockAdmin();
    uploadFileVersion.mockResolvedValue({ driveUrl: "https://drive.kommo.test", fileUuid: "file-8" });
    resolveVersionUuidByFile.mockRejectedValue(new KommoError("sin version_uuid", 0, true));

    await expect(resolverArchivoEnvio(admin, cfg, { ...envioBase }, NAME)).rejects.toMatchObject({
      retryable: true,
    });
    expect(updates).toHaveLength(0);
  });
});

describe("resolverArchivoEnvio — checkpoints legacy mal clasificados", () => {
  it("6. version_uuid que en realidad es file_uuid: se corrige sin reupload", async () => {
    const { admin, updates, downloads } = mockAdmin();
    classifyLegacyCheckpoint.mockResolvedValue({ fileUuid: "legacy-file", versionUuid: "ver-real" });

    const file = await resolverArchivoEnvio(
      admin,
      cfg,
      { ...envioBase, kommo_version_uuid: "legacy-file" },
      NAME,
    );

    expect(uploadFileVersion).not.toHaveBeenCalled();
    expect(resolveFileUuidByVersion).not.toHaveBeenCalled();
    expect(downloads).toEqual(["000402/ACEPTADO.pdf"]);
    expect(file).toEqual({ uuid: "legacy-file", versionUuid: "ver-real" });
  });

  it("7. la corrección persiste AMBOS checkpoints con el version_uuid real", async () => {
    const { admin, updates } = mockAdmin();
    classifyLegacyCheckpoint.mockResolvedValue({ fileUuid: "legacy-file", versionUuid: "ver-real" });

    await resolverArchivoEnvio(admin, cfg, { ...envioBase, kommo_version_uuid: "legacy-file" }, NAME);

    expect(updates).toEqual([
      { id: "envio-1", patch: { kommo_file_uuid: "legacy-file", kommo_version_uuid: "ver-real" } },
    ]);
  });

  it("404 (versión real legacy): se conserva la resolución por listado, sin reupload", async () => {
    const { admin, updates } = mockAdmin();
    classifyLegacyCheckpoint.mockResolvedValue(null);
    resolveFileUuidByVersion.mockResolvedValue("file-legacy-listado");

    const file = await resolverArchivoEnvio(
      admin,
      cfg,
      { ...envioBase, kommo_version_uuid: "ver-legacy" },
      NAME,
    );

    expect(uploadFileVersion).not.toHaveBeenCalled();
    expect(resolveFileUuidByVersion).toHaveBeenCalledWith(
      "https://drive.kommo.test",
      cfg,
      NAME,
      "ver-legacy",
      undefined,
      3,
    );
    expect(updates).toEqual([{ id: "envio-1", patch: { kommo_file_uuid: "file-legacy-listado" } }]);
    expect(file).toEqual({ uuid: "file-legacy-listado", versionUuid: "ver-legacy" });
  });

  it("otros errores HTTP no se convierten en silencio", async () => {
    const { admin } = mockAdmin();
    classifyLegacyCheckpoint.mockRejectedValue(new KommoError("Kommo 403", 403, false));

    await expect(
      resolverArchivoEnvio(admin, cfg, { ...envioBase, kommo_version_uuid: "x" }, NAME),
    ).rejects.toMatchObject({ status: 403 });
    expect(resolveFileUuidByVersion).not.toHaveBeenCalled();
    expect(uploadFileVersion).not.toHaveBeenCalled();
  });
});

describe("los resets de retry no borran los checkpoints", () => {
  const src = (p: string) => readFileSync(path.resolve(process.cwd(), p), "utf8");

  it("marcarError no toca kommo_version_uuid ni kommo_file_uuid", async () => {
    const { admin, updates } = mockAdmin();
    await marcarError(admin, "envio-1", 1, new Error("fallo"));
    const keys = Object.keys(updates[0].patch);
    expect(keys).not.toContain("kommo_version_uuid");
    expect(keys).not.toContain("kommo_file_uuid");
  });

  it("el reset del reintento manual solo toca campos de control", () => {
    const code = src("supabase/functions/kommo-send-contrato/index.ts");
    const reset = code.match(/\.update\(\{[^}]*intentos: 0[^}]*\}\)/s)?.[0] ?? "";
    expect(reset).toContain("intentos: 0");
    expect(reset).not.toContain("kommo_version_uuid");
    expect(reset).not.toContain("kommo_file_uuid");
  });

  it("el rescate de colgados no toca los checkpoints", () => {
    const code = src("supabase/functions/_shared/envio-cola.ts");
    const bloque = code.split("rescatarColgados")[1] ?? "";
    const patch = bloque.match(/\.update\(\{[^}]*\}\)/s)?.[0] ?? "";
    expect(patch).not.toContain("kommo_version_uuid");
    expect(patch).not.toContain("kommo_file_uuid");
  });

  it("11. el attach recibe EXACTAMENTE el file_uuid (nunca el version_uuid)", () => {
    const code = src("supabase/functions/_shared/envio-cola.ts");
    expect(code).toContain("(u) => attachFileToLead(cfg, leadId, u)");
    expect(code).toContain("(u) => leadHasFile(cfg, leadId, u)");
    expect(code).toMatch(/adjuntarIdempotente\([\s\S]*?file\.uuid,\s*\)/);
    expect(code).not.toContain("file.versionUuid,\n  );");
  });
});

describe("versionUuidsOf recorre todas las versiones embebidas", () => {
  it("encuentra la coincidencia aunque no sea la posición [0]", () => {
    const file = { _embedded: { versions: [{ uuid: "v-a" }, { uuid: "v-b" }, { uuid: "v-c" }] } };
    expect(versionUuidsOf(file)).toEqual(["v-a", "v-b", "v-c"]);
    expect(versionUuidsOf(file)).toContain("v-c");
  });

  it("mantiene las formas ya soportadas", () => {
    expect(versionUuidsOf({ version_uuid: "v1" })).toEqual(["v1"]);
    expect(versionUuidsOf({ version: { uuid: "v2" } })).toEqual(["v2"]);
    expect(versionUuidsOf({ versions: [{ uuid: "v3" }, { uuid: "v4" }] })).toEqual(["v3", "v4"]);
    expect(versionUuidsOf(null)).toEqual([]);
  });
});

describe("describeListing — logging estructural seguro", () => {
  it("distingue null, array plano y _embedded.files", () => {
    expect(describeListing(null)).toBe("listing=null");
    expect(describeListing([])).toBe("listing=array len=0");
    expect(describeListing([{ uuid: "x" }])).toBe("listing=array len=1");
    const hal = describeListing({ _page: 1, _embedded: { files: [{ uuid: "abc" }] } });
    expect(hal).toContain("listing=object");
    expect(hal).toContain("_embedded.keys=[files]");
    expect(hal).toContain("_embedded.files.len=1");
  });

  it("no expone uuids, nombres ni tokens", () => {
    const salida = describeListing({
      _embedded: { files: [{ uuid: "11111111-2222-3333-4444-555555555555", name: "Contrato-JUAN.pdf" }] },
    });
    expect(salida).not.toContain("11111111");
    expect(salida).not.toContain("JUAN");
    expect(salida).not.toMatch(/token/i);
  });
});
