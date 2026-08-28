import { afterEach, describe, expect, it, vi } from "vitest";
import { uploadFile } from "../../supabase/functions/_shared/kommo.ts";

const cfg = { subdomain: "demo", token: "TOKEN_TEST" };

interface PartCall {
  url: string;
  body: unknown;
  headers: Record<string, string>;
}

/** fetch simulado: cuenta → sesión → 3 partes → listado de archivos. Nunca sale a red. */
function mockFetch(bytes: Uint8Array, maxPartSize: number) {
  const parts: PartCall[] = [];
  let sessionBody: any = null;
  let parte = 0;

  const fetchMock = vi.fn(async (url: string, init: any = {}) => {
    const headers = (init.headers ?? {}) as Record<string, string>;
    const json = (data: unknown) =>
      new Response(JSON.stringify(data), { status: 200, headers: { "Content-Type": "application/json" } });

    if (url.includes("/api/v4/account")) return json({ drive_url: "https://drive.kommo.test" });

    if (url.endsWith("/v1.0/sessions")) {
      sessionBody = JSON.parse(init.body as string);
      return json({ max_part_size: maxPartSize, max_file_size: 10485760, upload_url: "https://drive.kommo.test/part/1" });
    }

    if (url.includes("/part/")) {
      parts.push({ url, body: init.body, headers });
      parte += 1;
      const enviados = parts.reduce((a, p) => a + (p.body as Uint8Array).byteLength, 0);
      if (enviados >= bytes.byteLength) return json({ uuid: "file-uuid-final" });
      return json({ next_url: `https://drive.kommo.test/part/${parte + 1}` });
    }

    if (url.includes("/v1.0/files/file-uuid-final")) {
      return json({ uuid: "file-uuid-final", version_uuid: "version-uuid-final", name: "contrato.pdf", size: bytes.byteLength });
    }


    throw new Error(`URL inesperada en el mock: ${url}`);
  });

  return { fetchMock, parts, session: () => sessionBody };
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("uploadFile — subida binaria por partes", () => {
  const bytes = new Uint8Array([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);

  it("envía 3 partes binarias de 4/4/2 bytes usando el next_url encadenado", async () => {
    const { fetchMock, parts, session } = mockFetch(bytes, 4);
    vi.stubGlobal("fetch", fetchMock);

    const res = await uploadFile(cfg as any, bytes, "contrato.pdf");
    expect(res).toEqual({ uuid: "file-uuid-final", versionUuid: "version-uuid-final" });

    // 3 POST de partes: 0..3, 4..7, 8..9
    expect(parts).toHaveLength(3);
    expect((parts[0].body as Uint8Array).byteLength).toBe(4);
    expect((parts[1].body as Uint8Array).byteLength).toBe(4);
    expect((parts[2].body as Uint8Array).byteLength).toBe(2);

    // Encadenado de next_url exacto.
    expect(parts[0].url).toBe("https://drive.kommo.test/part/1");
    expect(parts[1].url).toBe("https://drive.kommo.test/part/2");
    expect(parts[2].url).toBe("https://drive.kommo.test/part/3");

    // file_size declarado = tamaño real y suma exacta de las partes.
    expect(session().file_size).toBe(bytes.byteLength);
    const total = parts.reduce((a, p) => a + (p.body as Uint8Array).byteLength, 0);
    expect(total).toBe(session().file_size);
  });

  it("cada parte es binaria (no FormData), conserva MIME y Authorization", async () => {
    const { fetchMock, parts } = mockFetch(bytes, 4);
    vi.stubGlobal("fetch", fetchMock);
    await uploadFile(cfg as any, bytes, "contrato.pdf");

    for (const p of parts) {
      expect(p.body).toBeInstanceOf(Uint8Array);
      expect(p.body instanceof FormData).toBe(false);
      expect(p.headers["Content-Type"]).toBe("application/pdf");
      expect(p.headers.Authorization).toBe("Bearer TOKEN_TEST");
      // Sin overhead multipart: el cuerpo pesa exactamente lo que el chunk.
      expect((p.body as Uint8Array).byteLength).toBeLessThanOrEqual(4);
    }
  });

  it("la concatenación de los cuerpos enviados es byte a byte igual al archivo", async () => {
    const { fetchMock, parts } = mockFetch(bytes, 4);
    vi.stubGlobal("fetch", fetchMock);
    await uploadFile(cfg as any, bytes, "contrato.pdf");

    const concat = new Uint8Array(bytes.byteLength);
    let offset = 0;
    for (const p of parts) {
      const chunk = p.body as Uint8Array;
      concat.set(chunk, offset);
      offset += chunk.byteLength;
    }
    expect(offset).toBe(bytes.byteLength);
    expect(Array.from(concat)).toEqual(Array.from(bytes));
  });

  it("respeta un MIME distinto al PDF", async () => {
    const { fetchMock, parts } = mockFetch(bytes, 10);
    vi.stubGlobal("fetch", fetchMock);
    await uploadFile(cfg as any, bytes, "contrato.pdf", "image/png");
    expect(parts).toHaveLength(1);
    expect(parts[0].headers["Content-Type"]).toBe("image/png");
  });
});
