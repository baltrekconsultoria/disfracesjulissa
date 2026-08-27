import { readFileSync } from "node:fs";
import path from "node:path";
import { beforeEach, describe, expect, it, vi } from "vitest";

/** Mock del cliente Kommo: nunca sale a red. */
const uploadFileVersion = vi.fn();
const resolveFileUuidByVersion = vi.fn();
const getDriveUrl = vi.fn(async () => "https://drive.kommo.test");

vi.mock("../../supabase/functions/_shared/kommo.ts", async (importOriginal) => {
  const real = await importOriginal<typeof import("../../supabase/functions/_shared/kommo.ts")>();
  return {
    ...real,
    uploadFileVersion: (...a: any[]) => uploadFileVersion(...(a as [])),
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
  resolveFileUuidByVersion.mockReset();
  getDriveUrl.mockClear();
});

describe("resolverArchivoEnvio — checkpoints reanudables", () => {
  it("1. upload nuevo: persiste version_uuid ANTES de resolver el file_uuid", async () => {
    const { admin, updates } = mockAdmin();
    const orden: string[] = [];
    uploadFileVersion.mockImplementation(async () => {
      orden.push("upload");
      return { driveUrl: "https://drive.kommo.test", versionUuid: "ver-1" };
    });
    resolveFileUuidByVersion.mockImplementation(async () => {
      orden.push(`resolver(updates=${updates.length})`);
      return "file-1";
    });

    const file = await resolverArchivoEnvio(admin, cfg, { ...envioBase }, NAME);

    expect(file).toEqual({ uuid: "file-1", versionUuid: "ver-1" });
    expect(orden).toEqual(["upload", "resolver(updates=1)"]);
    expect(updates[0].patch).toEqual({ kommo_version_uuid: "ver-1" });
    expect(updates[1].patch).toEqual({ kommo_file_uuid: "file-1" });
  });

  it("2. version_uuid ya persistido: no se hace upload, sí se resuelve", async () => {
    const { admin, downloads } = mockAdmin();
    resolveFileUuidByVersion.mockResolvedValue("file-2");

    const file = await resolverArchivoEnvio(
      admin,
      cfg,
      { ...envioBase, kommo_version_uuid: "ver-previa" },
      NAME,
    );

    expect(uploadFileVersion).not.toHaveBeenCalled();
    // Se leen los bytes (una sola vez) para conocer el tamaño real del PDF.
    expect(downloads).toEqual(["000402/ACEPTADO.pdf"]);
    expect(resolveFileUuidByVersion).toHaveBeenCalledWith(
      "https://drive.kommo.test",
      cfg,
      NAME,
      "ver-previa",
      undefined,
      3,
    );
    expect(file).toEqual({ uuid: "file-2", versionUuid: "ver-previa" });
  });

  it("3. file_uuid ya persistido: ni upload ni resolver", async () => {
    const { admin, updates } = mockAdmin();

    const file = await resolverArchivoEnvio(
      admin,
      cfg,
      { ...envioBase, kommo_version_uuid: "ver-3", kommo_file_uuid: "file-3" },
      NAME,
    );

    expect(uploadFileVersion).not.toHaveBeenCalled();
    expect(resolveFileUuidByVersion).not.toHaveBeenCalled();
    expect(updates).toHaveLength(0);
    expect(file).toEqual({ uuid: "file-3", versionUuid: "ver-3" });
  });

  it("4. el resolver falla: el version_uuid queda persistido y el error es reintentable", async () => {
    const { admin, updates } = mockAdmin();
    uploadFileVersion.mockResolvedValue({ driveUrl: "https://drive.kommo.test", versionUuid: "ver-4" });
    resolveFileUuidByVersion.mockRejectedValue(new KommoError("sin file_uuid", 0, true));

    await expect(resolverArchivoEnvio(admin, cfg, { ...envioBase }, NAME)).rejects.toMatchObject({
      retryable: true,
    });
    expect(updates).toEqual([{ id: "envio-1", patch: { kommo_version_uuid: "ver-4" } }]);
  });

  it("5. el retry siguiente reutiliza el version_uuid y NO vuelve a subir el PDF", async () => {
    const primero = mockAdmin();
    uploadFileVersion.mockResolvedValue({ driveUrl: "https://drive.kommo.test", versionUuid: "ver-5" });
    resolveFileUuidByVersion.mockRejectedValueOnce(new KommoError("sin file_uuid", 0, true));
    await expect(resolverArchivoEnvio(primero.admin, cfg, { ...envioBase }, NAME)).rejects.toThrow();

    // La fila conserva el checkpoint escrito en el intento anterior.
    const persistido = primero.updates[0].patch.kommo_version_uuid as string;
    const segundo = mockAdmin();
    resolveFileUuidByVersion.mockResolvedValueOnce("file-5");

    const file = await resolverArchivoEnvio(
      segundo.admin,
      cfg,
      { ...envioBase, kommo_version_uuid: persistido },
      NAME,
    );

    expect(uploadFileVersion).toHaveBeenCalledTimes(1); // solo la del primer intento
    expect(segundo.downloads).toEqual(["000402/ACEPTADO.pdf"]); // solo para el tamaño, sin reupload
    expect(file.uuid).toBe("file-5");
  });

  it("6. cuando el resolver encuentra el file_uuid se persiste antes del attach", async () => {
    const { admin, updates } = mockAdmin();
    resolveFileUuidByVersion.mockResolvedValue("file-6");

    await resolverArchivoEnvio(admin, cfg, { ...envioBase, kommo_version_uuid: "ver-6" }, NAME);

    expect(updates).toEqual([{ id: "envio-1", patch: { kommo_file_uuid: "file-6" } }]);
  });

  it("fail-closed: si el UPDATE del checkpoint falla, no se continúa", async () => {
    const { admin } = mockAdmin({ updateError: "db caida" });
    uploadFileVersion.mockResolvedValue({ driveUrl: "https://drive.kommo.test", versionUuid: "ver-7" });

    await expect(resolverArchivoEnvio(admin, cfg, { ...envioBase }, NAME)).rejects.toMatchObject({
      name: "KommoError",
      retryable: true,
    });
    expect(resolveFileUuidByVersion).not.toHaveBeenCalled();
  });
});

describe("7. los resets de retry no borran los checkpoints", () => {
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
});

describe("8. versionUuidsOf recorre todas las versiones embebidas", () => {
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

describe("9. describeListing — logging estructural seguro", () => {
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

describe("10. resolverArchivoEnvio propaga el tamaño real del PDF", () => {
  it("pasa bytes.byteLength como fileSize al resolver (upload nuevo)", async () => {
    const { admin } = mockAdmin();
    uploadFileVersion.mockResolvedValue({ driveUrl: "https://drive.kommo.test", versionUuid: "ver-10" });
    resolveFileUuidByVersion.mockResolvedValue("file-10");

    await resolverArchivoEnvio(admin, cfg, { ...envioBase }, NAME);

    const args = resolveFileUuidByVersion.mock.calls[0];
    expect(args[3]).toBe("ver-10");
    expect(args[5]).toBe(3); // Uint8Array([1,2,3]).byteLength
  });

  it("con checkpoint existente sigue sin ejecutar uploadFileVersion y aun así pasa el tamaño", async () => {
    const { admin } = mockAdmin();
    resolveFileUuidByVersion.mockResolvedValue("file-11");

    await resolverArchivoEnvio(admin, cfg, { ...envioBase, kommo_version_uuid: "ver-11" }, NAME);

    expect(uploadFileVersion).not.toHaveBeenCalled();
    expect(resolveFileUuidByVersion.mock.calls[0][5]).toBe(3);
  });
});
