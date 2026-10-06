import { describe, it, expect, beforeEach } from "vitest";
import {
  validarPedidoRapido, ESTANDAR_PEDIDO, PIEZAS_FRECUENTES,
  PEDIDO_RAPIDO_SCOPE, pedidoDraftTieneContenido, readPedidoRapidoDraft, clearPedidoRapidoDraft,
  type PedidoRapidoDraft,
} from "@/components/inventory/DisfrazPedidoRapidoDialog";
import { saveScopedDraft, readScopedDraft } from "@/hooks/useAlquilerDraft";

const draftBase: PedidoRapidoDraft = {
  nombre: "MAGO OSCURO",
  genero: "adulto",
  talla: "M",
  precio: "80",
  piezas: ["CAPA", "GORRO"],
  masDatos: false,
  categoria: "FANTASIA",
  subcategorias: ["PERSONAJE INVENTADO"],
  temporada: "",
  ubic: { id: null, path: null },
};

beforeEach(() => localStorage.clear());

describe("alta rápida de disfraz a pedido", () => {
  it("exige nombre, talla y al menos una pieza", () => {
    expect(validarPedidoRapido({ nombre: "", talla: "M", piezas: ["CAPA"] })).toMatch(/nombre/);
    expect(validarPedidoRapido({ nombre: "MAGO", talla: "", piezas: ["CAPA"] })).toMatch(/talla/);
    expect(validarPedidoRapido({ nombre: "MAGO", talla: "M", piezas: [] })).toMatch(/pieza/);
    expect(validarPedidoRapido({ nombre: "MAGO", talla: "M", piezas: ["CAPA"] })).toBeNull();
  });
  it("usa los valores estándar del mismo alta", () => {
    expect(ESTANDAR_PEDIDO.categoria).toBe("otros");
    expect(ESTANDAR_PEDIDO.condicion_general).toBe("nuevo");
    expect(PIEZAS_FRECUENTES).toContain("CAPA");
  });
});

describe("borrador de la ventana de alta rápida", () => {
  it("detecta contenido guardable: nombre, piezas, talla o precio", () => {
    expect(pedidoDraftTieneContenido(null)).toBe(false);
    expect(pedidoDraftTieneContenido({ nombre: "  ", piezas: [] })).toBe(false);
    expect(pedidoDraftTieneContenido({ nombre: "MAGO", piezas: [] })).toBe(true);
    expect(pedidoDraftTieneContenido({ nombre: "", piezas: ["CAPA"] })).toBe(true);
    expect(pedidoDraftTieneContenido({ nombre: "", piezas: [], talla: "M" })).toBe(true);
    expect(pedidoDraftTieneContenido({ nombre: "", piezas: [], precio: "50" })).toBe(true);
  });

  it("guarda y restaura el avance completo (clic fuera / Escape / recarga)", () => {
    saveScopedDraft(PEDIDO_RAPIDO_SCOPE, "72696484", draftBase);
    const restaurado = readPedidoRapidoDraft("72696484");
    expect(restaurado).not.toBeNull();
    expect(restaurado?.nombre).toBe("MAGO OSCURO");
    expect(restaurado?.piezas).toEqual(["CAPA", "GORRO"]);
    expect(restaurado?.talla).toBe("M");
    expect(restaurado?.precio).toBe("80");
  });

  it("no restaura un borrador vacío (formulario limpio abre sin aviso)", () => {
    saveScopedDraft(PEDIDO_RAPIDO_SCOPE, "72696484", { ...draftBase, nombre: "", piezas: [], talla: "", precio: "" });
    expect(readPedidoRapidoDraft("72696484")).toBeNull();
  });

  it("aísla el borrador por usuario (DNI)", () => {
    saveScopedDraft(PEDIDO_RAPIDO_SCOPE, "72696484", draftBase);
    expect(readPedidoRapidoDraft("00000000")).toBeNull();
    expect(readPedidoRapidoDraft(null)).toBeNull();
    expect(readPedidoRapidoDraft("72696484")?.nombre).toBe("MAGO OSCURO");
  });

  it("descartar limpia el borrador y no vuelve a aparecer", () => {
    saveScopedDraft(PEDIDO_RAPIDO_SCOPE, "72696484", draftBase);
    clearPedidoRapidoDraft("72696484");
    expect(readPedidoRapidoDraft("72696484")).toBeNull();
    expect(readScopedDraft(PEDIDO_RAPIDO_SCOPE, "72696484")).toBeNull();
  });

  it("el borrador expirado (más de 7 días) se descarta solo", () => {
    const viejo = new Date(Date.now() - 8 * 24 * 60 * 60 * 1000).toISOString();
    localStorage.setItem(
      `alquiler_scoped_draft_v1_72696484_${PEDIDO_RAPIDO_SCOPE}`,
      JSON.stringify({ data: draftBase, savedAt: viejo })
    );
    expect(readPedidoRapidoDraft("72696484")).toBeNull();
  });

  it("guardar con éxito limpia el borrador (no reaparece al crear otro)", () => {
    saveScopedDraft(PEDIDO_RAPIDO_SCOPE, "72696484", draftBase);
    // simula el clearPedidoRapidoDraft que hace guardar() tras crear
    clearPedidoRapidoDraft("72696484");
    expect(readPedidoRapidoDraft("72696484")).toBeNull();
  });
});
