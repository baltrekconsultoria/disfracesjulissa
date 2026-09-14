import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";

const w = await import("../../supabase/functions/_shared/contrato-whatsapp.ts");
const { handleContratoPublico, tokenDeUrl, tokenParaLog } = await import(
  "../../supabase/functions/_shared/contrato-publico.ts"
);
const { prepararEventoWhatsapp, esSalidaInmediata } = await import(
  "../../supabase/functions/_shared/envio-cola.ts"
);

const BASE = "https://disfracesjulissa.lovable.app";
const TOKEN = "9c39d2fb-ee65-40e4-b383-aad32a8d0dbf";
const URL_OK = `${BASE}/contrato/${TOKEN}`;
const cfg = { subdomain: "demo", token: "T" } as any;
const LEAD = 62620625;

beforeAll(() => {
  (globalThis as any).Deno ??= { env: { get: () => undefined } };
});

afterEach(() => vi.unstubAllGlobals());

function lead(fields: { field_id: number; value: unknown }[]) {
  return { id: LEAD, custom_fields_values: fields.map((f) => ({ field_id: f.field_id, values: [{ value: f.value }] })) };
}

/** Kommo simulado: GET devuelve el lead acumulando lo que se ha ido parcheando. */
function stubKommo(inicial: { field_id: number; value: unknown }[] = [], opts: { aplicarPatch?: boolean } = {}) {
  const aplicar = opts.aplicarPatch !== false;
  const estado = new Map<number, unknown>(inicial.map((f) => [f.field_id, f.value]));
  const patches: any[] = [];
  const fetchMock = vi.fn(async (_url: string, init?: any) => {
    const method = (init?.method ?? "GET").toUpperCase();
    if (method === "PATCH") {
      const body = JSON.parse(init.body);
      patches.push(body);
      if (aplicar) {
        for (const f of body.custom_fields_values ?? []) estado.set(Number(f.field_id), f.values[0].value);
      }
      return new Response(JSON.stringify({ id: LEAD }), { status: 200 });
    }
    const fields = [...estado.entries()].map(([field_id, value]) => ({ field_id, value }));
    return new Response(JSON.stringify(lead(fields)), { status: 200 });
  });
  vi.stubGlobal("fetch", fetchMock);
  return { patches, fetchMock };
}

describe("URL pública y token", () => {
  it("1. token válido produce la URL de capability esperada", () => {
    expect(w.contratoPublicoUrl(TOKEN, BASE)).toBe(URL_OK);
    expect(w.esUuid(TOKEN)).toBe(true);
  });

  it("2. token inválido no construye URL", () => {
    expect(w.esUuid("123")).toBe(false);
    expect(() => w.contratoPublicoUrl("no-uuid", BASE)).toThrow();
  });

  it("token en el log queda truncado", () => {
    expect(tokenParaLog(TOKEN)).toBe("9c39d2fb…");
    expect(tokenParaLog(TOKEN)).not.toContain("aad32a8d0dbf");
  });

  it("extrae el token del path o del query", () => {
    expect(tokenDeUrl(`https://x/functions/v1/contrato-publico/${TOKEN}`)).toBe(TOKEN);
    expect(tokenDeUrl(`https://x/functions/v1/contrato-publico?token=${TOKEN}`)).toBe(TOKEN);
    expect(tokenDeUrl("https://x/functions/v1/contrato-publico")).toBeNull();
  });
});

describe("endpoint público del PDF", () => {
  const pdf = new Uint8Array([37, 80, 68, 70]);

  it("1. token válido devuelve el PDF", async () => {
    const r = await handleContratoPublico(new Request(`https://x/contrato-publico/${TOKEN}`), {
      buscarEnvio: async () => ({ pdf_path: "000402/ACEPTADO.pdf" }),
      descargarPdf: async () => pdf,
    });
    expect(r.status).toBe(200);
    expect(r.headers.get("Content-Type")).toBe("application/pdf");
  });

  it("2. token inválido → 404 sin filtrar nada", async () => {
    const r = await handleContratoPublico(new Request("https://x/contrato-publico/abc"), {
      buscarEnvio: async () => { throw new Error("no debe consultarse"); },
      descargarPdf: async () => pdf,
    });
    expect(r.status).toBe(404);
    expect(await r.text()).toBe("Contrato no disponible.");
  });

  it("3. token inexistente → 404", async () => {
    const r = await handleContratoPublico(new Request(`https://x/contrato-publico/${TOKEN}`), {
      buscarEnvio: async () => null,
      descargarPdf: async () => pdf,
    });
    expect(r.status).toBe(404);
  });

  it("4. pdf_path vacío → 410 y nunca se descarga", async () => {
    const descargar = vi.fn(async () => pdf);
    const r = await handleContratoPublico(new Request(`https://x/contrato-publico/${TOKEN}`), {
      buscarEnvio: async () => ({ pdf_path: null }),
      descargarPdf: descargar,
    });
    expect(r.status).toBe(410);
    expect(descargar).not.toHaveBeenCalled();
  });

  it("archivo ilegible → 410 sin exponer la ruta de storage", async () => {
    const r = await handleContratoPublico(new Request(`https://x/contrato-publico/${TOKEN}`), {
      buscarEnvio: async () => ({ pdf_path: "000402/ACEPTADO.pdf" }),
      descargarPdf: async () => null,
    });
    expect(r.status).toBe(410);
    expect(await r.text()).not.toContain("000402");
  });
});

describe("casos de negocio", () => {
  it("6/7. reserva: URL de reserva y solo su casilla", () => {
    expect(w.casoEnvio("ACEPTADO", false)).toBe("RESERVA");
    const campos = w.camposEvento("RESERVA", URL_OK);
    expect(campos).toEqual([
      { field_id: w.KOMMO_FIELDS.URL_RESERVA, value: URL_OK },
      { field_id: w.KOMMO_FIELDS.EVENTO_RESERVA, value: true },
    ]);
  });

  it("9. salida inmediata en ACEPTADO no dispara reserva", () => {
    expect(w.casoEnvio("ACEPTADO", true)).toBe("RESERVA_OMITIDA");
    expect(w.camposEvento("RESERVA_OMITIDA", URL_OK)).toEqual([]);
  });

  it("10/11. salida inmediata en RECIBÍ usa URL de entrega y su única casilla", () => {
    expect(w.casoEnvio("RECIBI", true)).toBe("SALIDA_INMEDIATA");
    const campos = w.camposEvento("SALIDA_INMEDIATA", URL_OK);
    expect(campos.map((c) => c.field_id)).toEqual([
      w.KOMMO_FIELDS.URL_ENTREGA,
      w.KOMMO_FIELDS.EVENTO_SALIDA_INMEDIATA,
    ]);
    expect(campos.some((c) => c.field_id === w.KOMMO_FIELDS.EVENTO_RESERVA)).toBe(false);
    expect(campos.some((c) => c.field_id === w.KOMMO_FIELDS.EVENTO_ENTREGA)).toBe(false);
  });

  it("14/15. entrega posterior marca entrega y nunca inmediata", () => {
    expect(w.casoEnvio("RECIBI", false)).toBe("ENTREGA_POSTERIOR");
    const campos = w.camposEvento("ENTREGA_POSTERIOR", URL_OK);
    expect(campos.map((c) => c.field_id)).toEqual([
      w.KOMMO_FIELDS.URL_ENTREGA,
      w.KOMMO_FIELDS.EVENTO_ENTREGA,
    ]);
    expect(campos.some((c) => c.field_id === w.KOMMO_FIELDS.EVENTO_SALIDA_INMEDIATA)).toBe(false);
  });

  it("17. los flags *_ENVIADO del Salesbot están vetados", () => {
    for (const caso of ["RESERVA", "SALIDA_INMEDIATA", "ENTREGA_POSTERIOR"] as const) {
      const campos = w.camposEvento(caso, URL_OK);
      expect(campos.some((c) => w.CAMPOS_PROHIBIDOS.includes(c.field_id))).toBe(false);
      expect(() => w.assertSinFlagsSalesbot(campos)).not.toThrow();
    }
    expect(() =>
      w.assertSinFlagsSalesbot([{ field_id: w.KOMMO_FIELDS.ENVIADO_RESERVA, value: true }]),
    ).toThrow(/Salesbot/);
  });
});

describe("16. conflictos de casillas", () => {
  const off = { reserva: false, salidaInmediata: false, entrega: false };
  it("reserva con inmediata o entrega ya marcadas falla cerrado", () => {
    expect(w.detectarConflicto("RESERVA", { ...off, salidaInmediata: true })).toBeTruthy();
    expect(w.detectarConflicto("RESERVA", { ...off, entrega: true })).toBeTruthy();
    expect(w.detectarConflicto("RESERVA", off)).toBeNull();
  });
  it("salida inmediata con reserva o entrega ya marcadas falla cerrado", () => {
    expect(w.detectarConflicto("SALIDA_INMEDIATA", { ...off, reserva: true })).toBeTruthy();
    expect(w.detectarConflicto("SALIDA_INMEDIATA", { ...off, entrega: true })).toBeTruthy();
  });
  it("13. entrega posterior admite la reserva previa y la conserva", () => {
    expect(w.detectarConflicto("ENTREGA_POSTERIOR", { ...off, reserva: true })).toBeNull();
    expect(w.detectarConflicto("ENTREGA_POSTERIOR", { ...off, salidaInmediata: true })).toBeTruthy();
  });
});

describe("preparación del lead (URL → casilla → verificación)", () => {
  it("8. reserva: parchea URL y casilla, y verifica antes de cualquier etapa", async () => {
    const { patches, fetchMock } = stubKommo();
    await prepararEventoWhatsapp(cfg, LEAD, "RESERVA", URL_OK);
    expect(patches).toHaveLength(1);
    const ids = patches[0].custom_fields_values.map((f: any) => f.field_id);
    expect(ids).toEqual([w.KOMMO_FIELDS.URL_RESERVA, w.KOMMO_FIELDS.EVENTO_RESERVA]);
    expect(patches[0].status_id).toBeUndefined();
    // GET previo, PATCH, GET de verificación.
    expect(fetchMock.mock.calls.length).toBe(3);
  });

  it("13. entrega posterior no borra la casilla de reserva previa", async () => {
    const { patches } = stubKommo([{ field_id: w.KOMMO_FIELDS.EVENTO_RESERVA, value: true }]);
    await prepararEventoWhatsapp(cfg, LEAD, "ENTREGA_POSTERIOR", URL_OK);
    const ids = patches[0].custom_fields_values.map((f: any) => f.field_id);
    expect(ids).not.toContain(w.KOMMO_FIELDS.EVENTO_RESERVA);
  });

  it("16. conflicto detectado: no se hace ningún PATCH", async () => {
    const { patches } = stubKommo([{ field_id: w.KOMMO_FIELDS.EVENTO_SALIDA_INMEDIATA, value: true }]);
    await expect(prepararEventoWhatsapp(cfg, LEAD, "RESERVA", URL_OK)).rejects.toThrow(/Conflicto/);
    expect(patches).toHaveLength(0);
  });

  it("19. si la verificación falla, se lanza y la etapa nunca se alcanza", async () => {
    stubKommo([], { aplicarPatch: false });
    await expect(prepararEventoWhatsapp(cfg, LEAD, "RESERVA", URL_OK)).rejects.toThrow(/WhatsApp/);
  });

  it("verificarCampos exige URL exacta y casilla marcada", () => {
    const okLead = lead([
      { field_id: w.KOMMO_FIELDS.URL_ENTREGA, value: URL_OK },
      { field_id: w.KOMMO_FIELDS.EVENTO_ENTREGA, value: true },
    ]);
    expect(w.verificarCampos("ENTREGA_POSTERIOR", okLead, URL_OK).ok).toBe(true);
    expect(w.verificarCampos("ENTREGA_POSTERIOR", okLead, `${BASE}/contrato/otro`).ok).toBe(false);
    const sinCheck = lead([{ field_id: w.KOMMO_FIELDS.URL_ENTREGA, value: URL_OK }]);
    expect(w.verificarCampos("ENTREGA_POSTERIOR", sinCheck, URL_OK).ok).toBe(false);
  });
});

describe("18. indicador persistente y retry idempotente", () => {
  function adminStub(respuestaAceptado: any) {
    return {
      from: () => ({
        select: () => ({
          eq: () => ({ eq: () => ({ maybeSingle: async () => ({ data: { respuesta: respuestaAceptado } }) }) }),
        }),
      }),
    } as any;
  }

  it("RECIBÍ hereda la salida inmediata sellada en la fila ACEPTADO", async () => {
    const admin = adminStub({ salida_inmediata: true });
    expect(await esSalidaInmediata(admin, { id: TOKEN, tipo: "RECIBI", numero_contrato: "000402" })).toBe(true);
    const admin2 = adminStub({ salida_inmediata: false });
    expect(await esSalidaInmediata(admin2, { id: TOKEN, tipo: "RECIBI", numero_contrato: "000402" })).toBe(false);
  });

  it("ACEPTADO usa su propio sello, sin consultar otras filas", async () => {
    const admin = { from: () => { throw new Error("no debe consultar"); } } as any;
    expect(await esSalidaInmediata(admin, { tipo: "ACEPTADO", respuesta: { salida_inmediata: true } })).toBe(true);
    expect(await esSalidaInmediata(admin, { tipo: "ACEPTADO", respuesta: {} })).toBe(false);
  });

  it("el retry reconstruye exactamente la misma URL (mismo kommo_envios.id)", () => {
    expect(w.contratoPublicoUrl(TOKEN, BASE)).toBe(w.contratoPublicoUrl(TOKEN.toUpperCase(), BASE));
  });
});
