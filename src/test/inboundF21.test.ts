import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import {
  MAX_INTENTOS_INBOUND,
  STUCK_MINUTES_INBOUND,
  agotado,
  clasificarSkuTexto,
  decidirOrden,
  discrepanciasCliente,
  estaColgado,
  mergeCamposCliente,
  proximoIntentoInbound,
  respuestaWebhook,
  sanitizarError,
} from "../../supabase/functions/_shared/inbound";
import { parseKommoWebhook } from "../../supabase/functions/_shared/kommo-webhook";

const SQL = readFileSync("supabase/sql-pendiente/20260901_f21_kommo_inbound_prereservas.sql", "utf8");
const FN_INBOUND = readFileSync("supabase/functions/kommo-inbound/index.ts", "utf8");
const FN_PROCESS = readFileSync("supabase/functions/kommo-process-inbound/index.ts", "utf8");
const FN_CONVERT = readFileSync("supabase/functions/kommo-convert-prereserva/index.ts", "utf8");

// ===========================================================================
// EVENTOS
// ===========================================================================
describe("F2.1 · eventos inbound", () => {
  it("1. dedupe_key repetido produce la misma clave (replay deduplicado)", () => {
    const pairs: [string, string][] = [
      ["account[id]", "31"],
      ["leads[status][0][id]", "62620625"],
      ["leads[status][0][status_id]", "110350100"],
      ["leads[status][0][pipeline_id]", "12309759"],
      ["leads[status][0][last_modified]", "1755600000"],
    ];
    const a = parseKommoWebhook(pairs)[0];
    const b = parseKommoWebhook([...pairs])[0];
    expect(a.dedupeKey).toBe(b.dedupeKey);
    expect(SQL).toMatch(/dedupe_key\s+text NOT NULL UNIQUE/);
    expect(FN_INBOUND).toContain("onConflict: 'dedupe_key', ignoreDuplicates: true");
  });

  it("2. claim concurrente: el UPDATE es condicional por estado, reintentable e intentos", () => {
    expect(FN_PROCESS).toContain(".in('estado', ['pendiente', 'error'])");
    expect(FN_PROCESS).toContain(".eq('reintentable', true)");
    expect(FN_PROCESS).toContain(".lt('intentos', MAX_INTENTOS_INBOUND)");
    expect(FN_PROCESS).toContain("estado: 'procesando'");
  });

  it("3. MAX_INTENTOS = 5 y marca de agotamiento", () => {
    expect(MAX_INTENTOS_INBOUND).toBe(5);
    expect(agotado(4)).toBe(false);
    expect(agotado(5)).toBe(true);
    expect(agotado(6)).toBe(true);
  });

  it("4. proximo_intento_at aplica backoff creciente y acotado", () => {
    const base = new Date("2026-09-01T00:00:00.000Z");
    const t = (i: number) => Date.parse(proximoIntentoInbound(i, base)) - base.getTime();
    expect(t(1)).toBe(60_000);
    expect(t(2)).toBe(5 * 60_000);
    expect(t(3)).toBe(15 * 60_000);
    expect(t(4)).toBe(60 * 60_000);
    expect(t(5)).toBe(180 * 60_000);
    expect(t(99)).toBe(180 * 60_000);
    expect(t(0)).toBe(60_000);
  });

  it("5. rescate de procesando colgado por timeout", () => {
    const ahora = new Date("2026-09-01T12:00:00.000Z");
    expect(estaColgado("2026-09-01T11:59:00.000Z", ahora)).toBe(false);
    expect(estaColgado("2026-09-01T11:40:00.000Z", ahora)).toBe(true);
    expect(estaColgado(null, ahora)).toBe(true);
    expect(estaColgado("no-es-fecha", ahora)).toBe(true);
    expect(STUCK_MINUTES_INBOUND).toBe(15);
    expect(SQL).toContain("rescatar_eventos_inbound_colgados");
    expect(FN_PROCESS).toContain("rescatar_eventos_inbound_colgados");
  });

  it("6. evento fuera de orden no sobrescribe la prereserva; igualdad sí procesa (dedupe_key UNIQUE protege el replay)", () => {
    // A. entrante < almacenado → ignorado
    expect(decidirOrden(199, 200)).toEqual({ procesar: false, motivo: "evento_fuera_de_orden" });
    // B. entrante == almacenado → procesa (dos cambios distintos dentro del mismo segundo)
    expect(decidirOrden(200, 200)).toEqual({ procesar: true });
    // C. entrante > almacenado → procesa
    expect(decidirOrden(201, 200)).toEqual({ procesar: true });
  });

  it("6c. dos eventos mismo lead + mismo last_modified pero status_id distinto → dedupe_key distinto → ambos pueden entrar", () => {
    const base = { accountId: 31, leadId: 62620625, lastModified: 1755600000 };
    const a = parseKommoWebhook([["leads[status][0][id]", "62620625"], ["leads[status][0][status_id]", "110350100"], ["leads[status][0][last_modified]", "1755600000"], ["account[id]", "31"]])[0];
    const b = parseKommoWebhook([["leads[status][0][id]", "62620625"], ["leads[status][0][status_id]", "96344683"], ["leads[status][0][last_modified]", "1755600000"], ["account[id]", "31"]])[0];
    expect(a.lastModified).toBe(base.lastModified);
    expect(b.lastModified).toBe(base.lastModified);
    expect(a.dedupeKey).not.toBe(b.dedupeKey);
    // Ambos pasarían el guard de orden si llegaran con igual marca almacenada
    expect(decidirOrden(a.lastModified, a.lastModified)).toEqual({ procesar: true });
    expect(decidirOrden(b.lastModified, b.lastModified)).toEqual({ procesar: true });
  });

  it("6d. replay exacto mismo account/lead/status/last_modified → misma dedupe_key", () => {
    const pairs: [string, string][] = [
      ["account[id]", "31"],
      ["leads[status][0][id]", "62620625"],
      ["leads[status][0][status_id]", "110350100"],
      ["leads[status][0][last_modified]", "1755600000"],
    ];
    const a = parseKommoWebhook([...pairs])[0];
    const b = parseKommoWebhook([...pairs])[0];
    expect(a.dedupeKey).toBe(b.dedupeKey);
    // La UNIQUE de dedupe_key en la migración elimina el segundo (replay exacto)
    expect(SQL).toMatch(/dedupe_key\s+text NOT NULL UNIQUE/);
  });

  it("6b. last_modified ausente: fail-closed solo si ya existe prereserva con marca", () => {
    expect(decidirOrden(null, 200)).toEqual({ procesar: false, motivo: "last_modified_ausente" });
    expect(decidirOrden(null, null)).toEqual({ procesar: true });
    expect(decidirOrden(150, null)).toEqual({ procesar: true });
  });

  it("7. evento ignorado guarda motivo sanitizado y deja de ser reintentable", () => {
    expect(FN_INBOUND).toContain("'pipeline_distinto'");
    expect(FN_INBOUND).toContain("'stage_distinto'");
    expect(FN_INBOUND).toContain("reintentable: !motivo");
    // Los motivos son códigos internos; el helper los persiste junto con el
    // estado terminal y no acepta que el evento vuelva a ser reclamable.
    expect(decidirOrden(100, 200)).toEqual({ procesar: false, motivo: "evento_fuera_de_orden" });
    expect(FN_PROCESS).toContain("await marcarIgnorado(decision.motivo)");
    expect(FN_PROCESS).toMatch(/const marcarIgnorado = async \(motivo: string\) => \{[\s\S]*motivo_ignorado: motivo, reintentable: false,/);
    expect(SQL).toMatch(/motivo_ignorado\s+text/);
  });

  it("8. evento nuevo sí actualiza la prereserva y persiste kommo_last_modified", () => {
    expect(decidirOrden(999, 1)).toEqual({ procesar: true });
    expect(FN_PROCESS).toContain("kommo_last_modified: ev.last_modified");
    expect(SQL).toMatch(/kommo_last_modified\s+bigint/);
  });
});

// ===========================================================================
// CLIENTE
// ===========================================================================
describe("F2.1 · resolución de cliente", () => {
  it("9/10/11/12. prioridad contact_id → DNI → teléfono → nuevo", () => {
    const orden = ["CONTACTO", "DNI", "TELEFONO", "NUEVO"].map((o) => SQL.indexOf(`v_origen := '${o}'`));
    expect(orden.every((i) => i > 0)).toBe(true);
    expect(orden[0]).toBeLessThan(orden[1]);
    expect(orden[1]).toBeLessThan(orden[2]);
    expect(orden[2]).toBeLessThan(orden[3]);
    expect(SQL).toContain("c.kommo_contact_id = v_pre.kommo_contact_id");
    expect(SQL).toContain("TRIM(c.dni) = v_dni");
    expect(SQL).toContain("c.telefono = ANY(v_variantes)");
  });

  it("13. cliente existente NO es sobrescrito", () => {
    const patch = mergeCamposCliente(
      { nombre: "MARIA PEREZ", dni: "12345678", telefono: "999888777", direccion: "AV LIMA 100" },
      { nombre: "maria", dni: "87654321", telefono: "51999000111", direccion: "OTRA" },
    );
    expect(patch).toEqual({});
    expect(SQL).toContain("Merge CONSERVADOR");
  });

  it("14. campos vacíos sí se completan, incluido kommo_contact_id nulo", () => {
    const patch = mergeCamposCliente(
      { nombre: "MARIA PEREZ", dni: "", telefono: null, direccion: "   ", kommo_contact_id: null },
      { nombre: "MARIA", dni: "12345678", telefono: "999888777", direccion: "AV LIMA 100", kommo_contact_id: 77 },
    );
    expect(patch).toEqual({
      dni: "12345678",
      telefono: "999888777",
      direccion: "AV LIMA 100",
      kommo_contact_id: 77,
    });
    expect(patch.nombre).toBeUndefined();
    expect(SQL).toContain("kommo_contact_id = COALESCE(c.kommo_contact_id, v_pre.kommo_contact_id)");
  });

  it("14b. las discrepancias quedan identificadas sin destruir el dato existente", () => {
    expect(
      discrepanciasCliente(
        { nombre: "MARIA PEREZ", dni: "12345678", telefono: "999888777" },
        { nombre: "maria perez", dni: "87654321", telefono: "" },
      ),
    ).toEqual(["dni"]);
  });

  it("15. advisory lock de 64 bits antes de cualquier búsqueda/alta por DNI", () => {
    const lock = SQL.indexOf("pg_advisory_xact_lock(hashtextextended");
    const primeraBusqueda = SQL.indexOf("c.kommo_contact_id = v_pre.kommo_contact_id");
    const insert = SQL.indexOf("INSERT INTO public.clientes");
    expect(lock).toBeGreaterThan(0);
    expect(lock).toBeLessThan(primeraBusqueda);
    expect(lock).toBeLessThan(insert);
    // No se introduce índice UNIQUE sobre clientes en esta migración.
    expect(SQL).not.toMatch(/UNIQUE INDEX[\s\S]{0,80}clientes/i);
  });
});

// ===========================================================================
// CONVERSIÓN
// ===========================================================================
describe("F2.1 · conversión prereserva → alquiler", () => {
  it("16/17. SKU único y multi-SKU comparten numero_contrato", () => {
    expect(SQL).toContain("FOREACH v_sku IN ARRAY v_skus LOOP");
    expect(SQL).toMatch(/RETURNING\s+alquileres\.numero_contrato\s+INTO\s+v_numero/);
    // Solo la primera fila obtiene el contrato; las siguientes reciben ese
    // mismo valor explícitamente, sin depender del espacio del SQL.
    expect(SQL).toMatch(/IF v_numero IS NULL THEN[\s\S]*?RETURNING\s+alquileres\.numero_contrato\s+INTO\s+v_numero;[\s\S]*?ELSE[\s\S]*?notas, numero_contrato[\s\S]*?v_numero\s*\)\s*;/);
  });

  it("18/19. SKU inexistente, inactivo o ambiguo aborta la conversión", () => {
    expect(SQL).toContain("SKUs no encontrados, inactivos o ambiguos");
    expect(SQL).toMatch(/WHERE UPPER\(d\.sku\) = s AND d\.activo = true\s*\)\s*<>\s*1/);
  });

  it("20. la disponibilidad la sigue validando el trigger existente (sin lógica nueva)", () => {
    expect(SQL).toContain("fn_validate_alquiler_disponible");
    expect(SQL).not.toContain("INSERT INTO public.traslados");
  });

  it("21. conversión idempotente cuando ya está convertida", () => {
    expect(SQL).toContain("IF v_pre.estado = 'convertida' AND v_pre.alquiler_numero_contrato IS NOT NULL THEN");
  });

  it("22. fecha_salida = fecha_recoge en todas las inserciones", () => {
    const inserts = SQL.match(/v_disfraz_id, v_cliente_id, v_pre\.fecha_recoge, v_pre\.fecha_recoge, v_pre\.fecha_devuelve/g);
    expect(inserts?.length).toBe(2);
    expect(SQL).toContain("fecha_salida, fecha_recoge, fecha_devuelve");
  });

  it("23. sin fecha_recoge (o sin devolución) no se convierte", () => {
    expect(SQL).toContain("IF v_pre.fecha_recoge IS NULL THEN");
    expect(SQL).toContain("Falta la fecha de recojo");
    expect(SQL).toContain("IF v_pre.fecha_devuelve IS NULL THEN");
  });

  it("24. total / a_cuenta / medio_pago se repiten en TODAS las filas", () => {
    const repetidos = SQL.match(/'reservado', false, v_pre\.total, v_pre\.a_cuenta, v_pre\.medio_pago/g);
    expect(repetidos?.length).toBe(2);
    expect(SQL).not.toMatch(/'reservado', false, NULL, NULL, v_pre\.medio_pago/);
  });

  it("25. kommo_lead_id se escribe en todas las filas", () => {
    const leads = SQL.match(/p_user_id, v_pre\.kommo_lead_id,/g);
    expect(leads?.length).toBe(2);
  });

  it("26. una sola transacción: cualquier RAISE revierte todo", () => {
    expect(SQL).toContain("LANGUAGE plpgsql");
    expect(SQL).toContain("SECURITY DEFINER");
    expect(SQL).toContain("SET search_path = public");
    expect(SQL).toContain("FOR UPDATE");
    // No hay bloques EXCEPTION que traguen errores dentro de la RPC.
    expect(SQL).not.toMatch(/EXCEPTION\s+WHEN/);
  });

  it("27. la Edge Function persiste estado error después de que la RPC falle", () => {
    expect(FN_CONVERT).toContain("estado: 'error'");
    expect(FN_CONVERT).toContain(".neq('estado', 'convertida')");
    const idxRpc = FN_CONVERT.indexOf("rpc('convert_kommo_prereserva'");
    const idxUpdate = FN_CONVERT.indexOf("estado: 'error'");
    expect(idxRpc).toBeLessThan(idxUpdate);
    expect(FN_CONVERT).toContain("sanitizarError");
  });
});

// ===========================================================================
// SKU vs TEXTO LIBRE
// ===========================================================================
describe("F2.1 · clasificación de disfraz solicitado", () => {
  it("reconoce SKUs exactos y los normaliza", () => {
    const r = clasificarSkuTexto("dj-000215, DJ-000458");
    expect(r.skus).toEqual(["DJ-000215", "DJ-000458"]);
    expect(r.esSkuExacto).toBe(true);
    expect(r.textoLibre).toBeNull();
  });

  it("marca el texto libre para revisión sin inventar matching difuso", () => {
    const r = clasificarSkuTexto("pony rosada talla M");
    expect(r.skus).toEqual([]);
    expect(r.esSkuExacto).toBe(false);
    expect(r.textoLibre).toBe("pony rosada talla M");
    expect(FN_PROCESS).toContain("texto_disfraz_solicitado: textoLibre");
  });

  it("mezcla de SKU y texto libre nunca se considera exacta", () => {
    const r = clasificarSkuTexto("DJ-000215 | pluto grande");
    expect(r.esSkuExacto).toBe(false);
    expect(r.skus).toEqual(["DJ-000215"]);
    expect(r.textoLibre).toBe("pluto grande");
  });
});

// ===========================================================================
// SEGURIDAD
// ===========================================================================
describe("F2.1 · seguridad", () => {
  it("28/29. SELECT de prereservas exige alquileres:read (o write/admin)", () => {
    expect(SQL).toContain('CREATE POLICY "kommo_prereservas_select_staff"');
    expect(SQL).toContain("has_permission(auth.uid(), 'alquileres', 'read')");
    expect(SQL).toContain("has_role(auth.uid(), 'admin'::app_role)");
  });

  it("30. UPDATE de prereservas exige alquileres:write; INSERT/DELETE denegados a usuarios", () => {
    expect(SQL).toContain('CREATE POLICY "kommo_prereservas_update_staff"');
    expect(SQL).toContain("GRANT SELECT, UPDATE ON public.kommo_prereservas TO authenticated");
    expect(SQL).not.toMatch(/CREATE POLICY[^;]*kommo_prereservas[^;]*FOR (INSERT|DELETE)/);
    expect(SQL).not.toMatch(/GRANT[^;]*DELETE[^;]*kommo_prereservas[^;]*authenticated/);
  });

  it("30b. eventos inbound: solo lectura para staff, escritura solo service_role", () => {
    expect(SQL).toContain("GRANT SELECT ON public.kommo_eventos_inbound TO authenticated");
    expect(SQL).toContain("GRANT ALL    ON public.kommo_eventos_inbound TO service_role");
    expect(SQL).not.toMatch(/CREATE POLICY[^;]*kommo_eventos_inbound[^;]*FOR (INSERT|UPDATE|DELETE)/);
  });

  it("31. un usuario normal no puede ejecutar la RPC directamente", () => {
    expect(SQL).toContain("REVOKE ALL ON FUNCTION public.convert_kommo_prereserva(uuid, uuid) FROM PUBLIC");
    expect(SQL).toContain("REVOKE ALL ON FUNCTION public.convert_kommo_prereserva(uuid, uuid) FROM authenticated");
    expect(SQL).toContain("GRANT EXECUTE ON FUNCTION public.convert_kommo_prereserva(uuid, uuid) TO service_role");
    expect(SQL).not.toMatch(/GRANT EXECUTE ON FUNCTION public\.convert_kommo_prereserva\(uuid, uuid\) TO authenticated/);
    expect(FN_CONVERT).toContain("authorize(req, 'alquileres', 'write')");
  });

  it("32. token inválido responde 401 y nunca persiste payload", () => {
    const r = respuestaWebhook("unauthorized");
    expect(r.status).toBe(401);
    expect(r.persiste).toBe(false);
    const idxToken = FN_INBOUND.indexOf("return responder('unauthorized')");
    const idxCreate = FN_INBOUND.indexOf("createClient(");
    expect(idxToken).toBeGreaterThan(0);
    expect(idxToken).toBeLessThan(idxCreate);
  });

  it("33. config_missing no devuelve falso éxito", () => {
    const r = respuestaWebhook("config_missing");
    expect(r.status).toBe(503);
    expect(r.body).toEqual({ accepted: false, error: "config_missing" });
    expect(r.persiste).toBe(false);
    const idxCfg = FN_INBOUND.indexOf("return responder('config_missing')");
    expect(idxCfg).toBeLessThan(FN_INBOUND.indexOf("createClient("));
  });

  it("contrato HTTP completo del webhook", () => {
    expect(respuestaWebhook("bad_request").status).toBe(400);
    expect(respuestaWebhook("accepted", { encolados: 1 })).toEqual({
      status: 200,
      body: { accepted: true, ignored: false, encolados: 1 },
      persiste: true,
    });
    expect(respuestaWebhook("ignored", { ignorados: 2 })).toEqual({
      status: 200,
      body: { accepted: true, ignored: true, ignorados: 2 },
      persiste: true,
    });
    expect(respuestaWebhook("persist_error").status).toBe(500);
  });

  it("los errores persistidos van sanitizados (sin token ni bearer ni stack)", () => {
    const msg = sanitizarError(new Error("fallo en https://x/y?token=abcdef con Bearer eyJhbGciOi.J9.sig\n  at foo()"));
    expect(msg).toContain("token=***");
    expect(msg).toContain("Bearer ***");
    expect(msg).not.toContain("abcdef");
    expect(msg).not.toContain("at foo()");
    expect(sanitizarError("x".repeat(900)).length).toBe(500);
  });
});

// ===========================================================================
// EVIDENCIA HISTÓRICA
// ===========================================================================
describe("F2.1 · migración", () => {
  it("conserva el SQL original de 2026-08-19 como evidencia y no lo reutiliza", () => {
    const original = readFileSync("supabase/sql-pendiente/20260819_kommo_inbound_prereservas.sql", "utf8");
    expect(original).toContain("INERTE — NO EJECUTADA");
    // El original ponía total/a_cuenta solo en la primera fila: el nuevo no.
    expect(original).toContain("'reservado', false, NULL, NULL, v_pre.medio_pago");
    expect(SQL).not.toContain("'reservado', false, NULL, NULL, v_pre.medio_pago");
  });

  it("no toca tablas existentes ni crea triggers sobre ellas", () => {
    expect(SQL).not.toMatch(/ALTER TABLE public\.(alquileres|clientes|disfraces|kommo_envios)/);
    expect(SQL).not.toMatch(/CREATE TRIGGER[^;]*ON public\.(alquileres|clientes|disfraces)/);
  });

  it("revisado_por usa el patrón real del proyecto: FK a auth.users(id)", () => {
    expect(SQL).toContain("revisado_por             uuid REFERENCES auth.users(id)");
    expect(SQL).toContain("cliente_id               uuid REFERENCES public.clientes(id)");
  });

  it("no introduce todavía tipo_aceptacion ni evidencia_aceptacion", () => {
    expect(SQL).not.toContain("tipo_aceptacion");
    expect(SQL).not.toContain("evidencia_aceptacion");
  });
});
