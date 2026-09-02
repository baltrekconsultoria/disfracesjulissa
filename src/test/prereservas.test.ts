import { describe, it, expect } from "vitest";
import {
  ETIQUETA_POR_RESOLVER, agregarSku, coincideBusqueda, disfrazPorResolver, docOculto,
  esCampoEditable, estadoEfectivo, faltantesPrereserva, filtrarPrereservas,
  hayDiscrepanciaEstado, mensajeErrorConversion, puedeConvertir, quitarSku,
  resumenConversion, skusDePrereserva, yaConvertida, type Prereserva,
} from "@/lib/prereservas";

function pre(over: Partial<Prereserva> = {}): Prereserva {
  return {
    id: "p1",
    kommo_lead_id: 111,
    kommo_contact_id: 222,
    pipeline_id: 1,
    status_id: 2,
    kommo_last_modified: 1000,
    nombre: "BARBARA JIMENEZ",
    dni: "12345678",
    telefono: "987654321",
    direccion: "AV SIEMPRE VIVA 123",
    fecha_recoge: "2026-09-10T10:00:00Z",
    fecha_devuelve: "2026-09-12T10:00:00Z",
    sku_texto: "DJ-000123",
    texto_disfraz_solicitado: null,
    total: 120,
    a_cuenta: 50,
    medio_pago: "YAPE",
    canal_origen: "WHATSAPP",
    cliente_id: null,
    cliente_match_origen: null,
    estado: "completa",
    faltantes: [],
    ultimo_error: null,
    alquiler_numero_contrato: null,
    revisado_por: null,
    revisado_at: null,
    created_at: "2026-09-01T12:00:00Z",
    updated_at: "2026-09-01T12:00:00Z",
    ...over,
  };
}

describe("faltantes (espejo de la RPC)", () => {
  it("sin faltantes cuando todos los datos obligatorios están", () => {
    expect(faltantesPrereserva(pre())).toEqual([]);
  });

  it("detecta nombre, documento, teléfono, dirección, SKU y fechas", () => {
    const campos = faltantesPrereserva(
      pre({ nombre: " ", dni: "1", telefono: "12", direccion: null, sku_texto: null, fecha_recoge: null, fecha_devuelve: null }),
    ).map((f) => f.campo);
    expect(campos).toEqual(
      expect.arrayContaining(["nombre", "dni", "telefono", "direccion", "sku_texto", "fecha_recoge", "fecha_devuelve"]),
    );
  });

  it("exige devolución posterior al recojo", () => {
    const f = faltantesPrereserva(pre({ fecha_devuelve: "2026-09-09T10:00:00Z" }));
    expect(f.some((x) => x.campo === "fecha_devuelve")).toBe(true);
  });

  it("exige lead de Kommo", () => {
    const f = faltantesPrereserva(pre({ kommo_lead_id: null as any }));
    expect(f.some((x) => x.campo === "kommo_lead_id")).toBe(true);
  });
});

describe("estado efectivo y discrepancias", () => {
  it("completa cuando no hay faltantes", () => {
    expect(estadoEfectivo(pre())).toBe("completa");
  });
  it("requiere revisión cuando faltan datos aunque esté guardada como completa", () => {
    const p = pre({ dni: null, estado: "completa" });
    expect(estadoEfectivo(p)).toBe("requiere_revision");
    expect(hayDiscrepanciaEstado(p)).toBe(true);
  });
  it("convertida manda sobre todo lo demás", () => {
    const p = pre({ estado: "convertida", dni: null });
    expect(estadoEfectivo(p)).toBe("convertida");
    expect(hayDiscrepanciaEstado(p)).toBe(false);
    expect(yaConvertida(p)).toBe(true);
  });
});

describe("permisos de conversión", () => {
  it("bloqueada sin permiso de escritura", () => {
    expect(puedeConvertir(pre(), false)).toBe(false);
  });
  it("bloqueada con faltantes", () => {
    expect(puedeConvertir(pre({ sku_texto: null }), true)).toBe(false);
  });
  it("habilitada completa y con permiso", () => {
    expect(puedeConvertir(pre(), true)).toBe(true);
  });
  it("una prereserva convertida no puede reconvertirse", () => {
    expect(puedeConvertir(pre({ estado: "convertida", alquiler_numero_contrato: "000500" }), true)).toBe(false);
  });
});

describe("edición controlada", () => {
  it("permite los campos de negocio", () => {
    for (const c of ["nombre", "dni", "telefono", "direccion", "fecha_recoge", "fecha_devuelve", "sku_texto", "texto_disfraz_solicitado", "total", "a_cuenta", "medio_pago", "canal_origen"]) {
      expect(esCampoEditable(c)).toBe(true);
    }
  });
  it("bloquea la identidad Kommo", () => {
    expect(esCampoEditable("kommo_lead_id")).toBe(false);
    expect(esCampoEditable("kommo_contact_id")).toBe(false);
    expect(esCampoEditable("kommo_last_modified")).toBe(false);
  });
});

describe("SKU y texto libre", () => {
  it("texto libre sin SKU queda por resolver", () => {
    const p = pre({ sku_texto: null, texto_disfraz_solicitado: "Hombre Araña talla M" });
    expect(disfrazPorResolver(p)).toBe(true);
    expect(ETIQUETA_POR_RESOLVER).toBe("Disfraz por resolver");
  });
  it("selección manual guarda el SKU exacto sin duplicar", () => {
    expect(agregarSku(null, "dj-000123")).toBe("DJ-000123");
    expect(agregarSku("DJ-000123", "DJ-000123")).toBe("DJ-000123");
    expect(agregarSku("DJ-000123", "dj-000999")).toBe("DJ-000123, DJ-000999");
    expect(quitarSku("DJ-000123, DJ-000999", "dj-000123")).toBe("DJ-000999");
  });
  it("split igual que la RPC", () => {
    expect(skusDePrereserva("dj-1; dj-2\ndj-3|dj-1")).toEqual(["DJ-1", "DJ-2", "DJ-3"]);
  });
});

describe("listado", () => {
  const rows = [
    pre({ id: "a", created_at: "2026-09-01T10:00:00Z", nombre: "ANA", estado: "pendiente", sku_texto: "DJ-000001" }),
    pre({ id: "b", created_at: "2026-09-03T10:00:00Z", nombre: "BRUNO", estado: "error" }),
    pre({ id: "c", created_at: "2026-09-02T10:00:00Z", nombre: "CARLA", estado: "convertida" }),
  ];

  it("estado vacío devuelve lista vacía", () => {
    expect(filtrarPrereservas([], {})).toEqual([]);
  });
  it("ordena reciente primero", () => {
    expect(filtrarPrereservas(rows, {}).map((r) => r.id)).toEqual(["b", "c", "a"]);
  });
  it("filtra por estado", () => {
    expect(filtrarPrereservas(rows, { estado: "error" }).map((r) => r.id)).toEqual(["b"]);
  });
  it("busca por nombre, SKU y lead", () => {
    expect(filtrarPrereservas(rows, { search: "carla" }).map((r) => r.id)).toEqual(["c"]);
    expect(filtrarPrereservas(rows, { search: "DJ-000001" }).map((r) => r.id)).toEqual(["a"]);
    expect(coincideBusqueda(rows[0], "111")).toBe(true);
    expect(coincideBusqueda(rows[0], "zzz")).toBe(false);
  });
  it("oculta parcialmente el documento", () => {
    expect(docOculto("12345678")).toBe("•••••678");
    expect(docOculto(null)).toBe("—");
  });
});

describe("conversión", () => {
  it("resumen previo a confirmar", () => {
    const r = resumenConversion(pre());
    expect(r).toMatchObject({ cliente: "BARBARA JIMENEZ", skus: ["DJ-000123"], total: 120, aCuenta: 50, leadId: 111 });
  });
  it("sanea el error devuelto", () => {
    expect(mensajeErrorConversion(new Error("SKUs no encontrados, inactivos o ambiguos: DJ-9"))).toMatch(/SKU/);
    expect(mensajeErrorConversion(new Error("El disfraz requiere traslado"))).toMatch(/traslado/i);
    expect(mensajeErrorConversion("")).toMatch(/No se pudo convertir/);
  });
});
