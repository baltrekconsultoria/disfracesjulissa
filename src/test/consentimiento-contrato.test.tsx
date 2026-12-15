import { describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { render, screen, fireEvent } from "@testing-library/react";
import jsPDF from "jspdf";

vi.mock("@/integrations/supabase/client", () => ({ supabase: { rpc: vi.fn(), from: vi.fn(), auth: { getUser: vi.fn() } } }));
vi.mock("@/components/alquileres/SignaturePad", async () => {
  const React = await import("react");
  return { default: React.forwardRef((p: { onChange?: (e: boolean) => void }, ref) => {
    React.useImperativeHandle(ref, () => ({ isEmpty: () => false, clear: () => {}, toDataURL: () => "data:image/png;base64,FIRMA" }));
    return <button type="button" onClick={() => p.onChange?.(false)}>firmar</button>;
  }) };
});
vi.mock("@/components/alquileres/ClienteEditDialog", () => ({ default: () => null }));

import FirmaClienteDialog from "@/components/alquileres/FirmaClienteDialog";
import { drawCondicionesYFirmas } from "@/components/alquileres/ContractPDF";
import {
  AUTORIZACION_COMERCIAL_TEXTO, AUTORIZACION_COMERCIAL_VERSION, AVISO_NO_REGISTRADA, CONSENTIMIENTO_EN_CONTRATO_HABILITADO,
  consultarConstanciaComercial, crearRegistroConsentimientoContrato, seOfreceAutorizacionComercial, textoConstanciaComercial,
} from "@/lib/comercial/consentimientoContrato";

const TEXTO_AUTORIZADO = "Autorizo voluntariamente a Disfraces Julissa a enviarme promociones, novedades, beneficios y solicitudes de cumpleaños por WhatsApp a mi número registrado. Puedo retirar esta autorización en cualquier momento respondiendo BAJA.";
const aceptacion = (resultado: string) => ({ id: "a1", numero_contrato: "000700", resultado, consentimiento_id: "k1", telefono: "+51910000001", texto_version: AUTORIZACION_COMERCIAL_VERSION, firma_at: "2026-12-15T19:00:00Z", created_at: "2026-12-15T19:00:01Z" });

describe("texto de la autorización comercial", () => {
  it("es el texto autorizado y coincide con el guardado en el servidor", () => {
    expect(AUTORIZACION_COMERCIAL_TEXTO).toBe(TEXTO_AUTORIZADO);
    const sql = readFileSync("docs/comercial-v5/sql/10_consentimiento_contrato.sql", "utf8");
    expect(sql).toContain(`'${AUTORIZACION_COMERCIAL_VERSION}',\n '${AUTORIZACION_COMERCIAL_TEXTO}'`);
  });
  it("permanece apagada hasta la autorización de publicación", () => {
    expect(CONSENTIMIENTO_EN_CONTRATO_HABILITADO).toBe(false);
  });
});

describe("casilla opcional en la firma del contrato", () => {
  const abrir = (ofrecer: boolean, onConfirm = vi.fn()) => {
    const r = render(<FirmaClienteDialog open onClose={() => {}} clienteId="c1" clienteNombre="CLIENTE SINTETICO" onConfirm={onConfirm} ofrecerAutorizacionComercial={ofrecer} />);
    return { ...r, onConfirm };
  };
  const firmarYAceptarTerminos = () => {
    fireEvent.click(screen.getByRole("button", { name: "firmar" }));
    fireEvent.click(screen.getByRole("checkbox", { name: "El cliente acepta los términos y condiciones del contrato" }));
  };
  const confirmar = () => screen.getByRole("button", { name: /Confirmar firma y generar contrato/ });

  it("muestra el texto exacto, desmarcada por defecto", () => {
    abrir(true);
    const casilla = screen.getByRole("checkbox", { name: TEXTO_AUTORIZADO });
    expect(casilla).not.toBeChecked();
  });
  it("no impide contratar si el cliente no la marca", async () => {
    const { onConfirm } = abrir(true);
    firmarYAceptarTerminos();
    expect(confirmar()).toBeEnabled();
    fireEvent.click(confirmar());
    await vi.waitFor(() => expect(onConfirm).toHaveBeenCalledWith("data:image/png;base64,FIRMA", { autorizaComercial: false }));
  });
  it("marcarla no sustituye a los términos obligatorios", () => {
    abrir(true);
    fireEvent.click(screen.getByRole("button", { name: "firmar" }));
    fireEvent.click(screen.getByRole("checkbox", { name: TEXTO_AUTORIZADO }));
    expect(confirmar()).toBeDisabled();
  });
  it("aceptar los términos no marca la autorización comercial", () => {
    abrir(true);
    firmarYAceptarTerminos();
    expect(screen.getByRole("checkbox", { name: TEXTO_AUTORIZADO })).not.toBeChecked();
  });
  it("entrega la selección afirmativa solo al confirmar la firma", async () => {
    const { onConfirm } = abrir(true);
    fireEvent.click(screen.getByRole("checkbox", { name: TEXTO_AUTORIZADO }));
    expect(onConfirm).not.toHaveBeenCalled();
    firmarYAceptarTerminos();
    fireEvent.click(confirmar());
    await vi.waitFor(() => expect(onConfirm).toHaveBeenCalledWith("data:image/png;base64,FIRMA", { autorizaComercial: true }));
  });
  it("vuelve a empezar desmarcada al reabrir la ventana (no se arrastra al siguiente cliente)", () => {
    const props = { onClose: () => {}, clienteNombre: "X", onConfirm: vi.fn(), ofrecerAutorizacionComercial: true };
    const { rerender } = render(<FirmaClienteDialog open clienteId="c1" {...props} />);
    fireEvent.click(screen.getByRole("checkbox", { name: TEXTO_AUTORIZADO }));
    expect(screen.getByRole("checkbox", { name: TEXTO_AUTORIZADO })).toBeChecked();
    rerender(<FirmaClienteDialog open={false} clienteId="c1" {...props} />);
    rerender(<FirmaClienteDialog open clienteId="c2" {...props} />);
    expect(screen.getByRole("checkbox", { name: TEXTO_AUTORIZADO })).not.toBeChecked();
  });
  it("con la función apagada la ventana queda como hoy", async () => {
    const { onConfirm } = abrir(false);
    expect(screen.queryByTestId("autorizacion-comercial")).toBeNull();
    firmarYAceptarTerminos();
    fireEvent.click(confirmar());
    await vi.waitFor(() => expect(onConfirm).toHaveBeenCalledWith("data:image/png;base64,FIRMA", { autorizaComercial: false }));
  });
  it("no se ofrece si el cliente respondió NO a la Cláusula 6", () => {
    expect(seOfreceAutorizacionComercial(true, { acepta_datos_personales: false })).toBe(false);
    expect(seOfreceAutorizacionComercial(true, { acepta_datos_personales: true })).toBe(true);
    expect(seOfreceAutorizacionComercial(false, { acepta_datos_personales: true })).toBe(false);
    expect(seOfreceAutorizacionComercial(true, null)).toBe(false);
  });
});

describe("registro tras la firma", () => {
  it("no llama al servidor sin casilla marcada, sin firma guardada o con la función apagada", async () => {
    const rpc = vi.fn();
    const registrar = crearRegistroConsentimientoContrato(rpc, true);
    expect(await registrar("000700", false, true)).toEqual({ estado: "omitido" });
    expect(await registrar("000700", true, false)).toEqual({ estado: "omitido" });
    expect(await registrar(null, true, true)).toEqual({ estado: "omitido" });
    expect(await crearRegistroConsentimientoContrato(rpc, false)("000700", true, true)).toEqual({ estado: "omitido" });
    expect(rpc).not.toHaveBeenCalled();
  });
  it("envía contrato, versión y texto exactos y devuelve la constancia", async () => {
    const rpc = vi.fn().mockResolvedValue({ data: aceptacion("registrado"), error: null });
    const r = await crearRegistroConsentimientoContrato(rpc, true)("000700", true, true);
    expect(rpc).toHaveBeenCalledTimes(1);
    expect(rpc).toHaveBeenCalledWith("registrar_consentimiento_contrato_v5", { p_numero_contrato: "000700", p_texto_version: "CONTRATO-WHATSAPP-V1", p_texto: TEXTO_AUTORIZADO });
    expect(r).toMatchObject({ estado: "ok", constancia: { texto_version: "CONTRATO-WHATSAPP-V1" } });
  });
  it("una BAJA no produce constancia y avisa al personal", async () => {
    const rpc = vi.fn().mockResolvedValue({ data: { ...aceptacion("bloqueado_baja"), consentimiento_id: null }, error: null });
    const r = await crearRegistroConsentimientoContrato(rpc, true)("000700", true, true);
    expect(r).toMatchObject({ estado: "ok", constancia: null });
    expect(r.estado === "ok" && r.aviso).toContain("BAJA");
  });
  it("un fallo del servidor nunca interrumpe el contrato", async () => {
    const conError = vi.fn().mockResolvedValue({ data: null, error: { message: "FUERA_DE_PLAZO" } });
    expect(await crearRegistroConsentimientoContrato(conError, true)("000700", true, true)).toEqual({ estado: "error", aviso: AVISO_NO_REGISTRADA });
    const caida = vi.fn().mockRejectedValue(new Error("red"));
    expect(await crearRegistroConsentimientoContrato(caida, true)("000700", true, true)).toEqual({ estado: "error", aviso: AVISO_NO_REGISTRADA });
  });
});

describe("constancia en el PDF", () => {
  async function textos(constancia: string | null) {
    const doc = new jsPDF({ unit: "mm", format: "a4" });
    const out: { t: string; y: number }[] = [];
    const real = doc.text.bind(doc);
    (doc as any).text = (t: string | string[], x: number, y: number, o?: any) => { out.push({ t: Array.isArray(t) ? t.join(" ") : t, y }); return real(t as any, x, y, o); };
    await drawCondicionesYFirmas(doc, 215, true, { clienteNombre: "CLIENTE SINTETICO", clienteDni: "00000000" } as any, { constanciaComercial: constancia });
    return { out, pageH: doc.internal.pageSize.getHeight() };
  }
  it("los contratos sin autorización se imprimen igual que antes", async () => {
    const sin = await textos(null);
    const doc = new jsPDF({ unit: "mm", format: "a4" });
    const antes: string[] = []; const real = doc.text.bind(doc);
    (doc as any).text = (t: string | string[], x: number, y: number, o?: any) => { antes.push(`${Array.isArray(t) ? t.join(" ") : t}@${y}`); return real(t as any, x, y, o); };
    await drawCondicionesYFirmas(doc, 215, true, { clienteNombre: "CLIENTE SINTETICO", clienteDni: "00000000" } as any);
    expect(sin.out.map(o => `${o.t}@${o.y}`)).toEqual(antes);
    expect(sin.out.some(o => o.t.includes("Autorización comercial"))).toBe(false);
  });
  it("con autorización añade la constancia y el pie sigue dentro de la hoja", async () => {
    const con = await textos(textoConstanciaComercial({ texto_version: "CONTRATO-WHATSAPP-V1" }));
    expect(con.out.map(o => o.t).join(" ")).toContain("Autorización comercial por WhatsApp: SÍ");
    for (const o of con.out) expect(o.y).toBeLessThanOrEqual(con.pageH - 4);
    expect(con.out.some(o => o.t === "¡Gracias por su preferencia!")).toBe(true);
  });
  it("no consulta constancias con la función apagada", async () => {
    const rpc = vi.fn();
    expect(await consultarConstanciaComercial("000700", false, rpc)).toBeNull();
    expect(rpc).not.toHaveBeenCalled();
    const activo = vi.fn().mockResolvedValue({ data: null, error: null });
    expect(await consultarConstanciaComercial("000001", true, activo)).toBeNull();
  });
});
