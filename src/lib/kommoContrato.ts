import { supabase } from "@/integrations/supabase/client";
import { buildContratoBlobByNumero } from "@/components/alquileres/ContractPDF";
import { toast } from "sonner";

export type MomentoContrato = "ACEPTADO" | "RECIBI";

export interface EnvioKommoResult {
  ok: boolean;
  skipped?: boolean;
  message?: string;
  envioId?: string;
  pdfPath?: string;
}

/** Ruta estable e idempotente del snapshot del contrato por momento. */
export function contratoPdfPath(numeroContrato: string, tipo: MomentoContrato): string {
  return `${numeroContrato}/${tipo}.pdf`;
}

const MAX_PDF_BYTES = 10 * 1024 * 1024;

/** Invoca la edge function para un envío ya registrado (no regenera el PDF). */
async function invocarEnvio(envioId: string, pdfPath?: string | null): Promise<EnvioKommoResult> {
  const { data, error } = await supabase.functions.invoke("kommo-send-contrato", {
    body: { envio_id: envioId },
  });
  if (error) return { ok: false, message: error.message, envioId, pdfPath: pdfPath ?? undefined };
  const r = (data as any)?.resultados?.[0];
  return {
    ok: Boolean((data as any)?.success),
    skipped: Boolean(r?.skipped ?? (data as any)?.skipped),
    message: r?.message ?? (data as any)?.message,
    envioId,
    pdfPath: pdfPath ?? undefined,
  };
}

/**
 * Disparo de un momento del contrato (ACEPTADO / RECIBÍ).
 *
 * El snapshot PDF es INMUTABLE por momento: solo se genera y sube la primera vez.
 * - Si ya existe un envío `enviado_kommo` o `procesando`: se omite sin tocar nada.
 * - Si existe `pendiente` o `error`: se reutiliza la fila y su `pdf_path` (equivale a un
 *   reintento), sin regenerar el snapshot ni resetear el estado manualmente.
 * - Si no existe fila: se genera el PDF, se valida (PDF y ≤ 10 MB), se sube y se inserta.
 *
 * Nunca lanza: cualquier fallo se devuelve como { ok: false } para no bloquear la firma.
 */
export async function enviarContratoAKommo(
  numeroContrato: string,
  tipo: MomentoContrato,
  extra?: { notas_traslado?: string | null; salida_inmediata?: boolean },
): Promise<EnvioKommoResult> {
  if (!numeroContrato) return { ok: false, message: "Contrato sin número." };

  try {
    // 1. ¿Ya existe el envío de este momento? Nunca se regenera el snapshot.
    const { data: existente, error: exErr } = await supabase
      .from("kommo_envios")
      .select("id, estado, pdf_path")
      .eq("numero_contrato", numeroContrato)
      .eq("tipo", tipo)
      .maybeSingle();
    if (exErr) throw exErr;

    if (existente) {
      const e = existente as any;
      if (e.estado === "enviado_kommo") {
        return { ok: true, skipped: true, message: "El contrato ya fue enviado a Kommo.", envioId: e.id, pdfPath: e.pdf_path };
      }
      if (e.estado === "procesando") {
        return { ok: true, skipped: true, message: "El envío ya se está procesando.", envioId: e.id, pdfPath: e.pdf_path };
      }
      // pendiente / error → reintento sobre el snapshot existente.
      return await invocarEnvio(e.id, e.pdf_path);
    }

    // 2. Primer disparo: un solo PDF por momento, con el estado actual del contrato.
    const built = await buildContratoBlobByNumero(numeroContrato, extra);
    if (!built) return { ok: false, message: "No se pudo generar el PDF del contrato." };
    const { blob, rows } = built;
    if (blob.type && blob.type !== "application/pdf") {
      return { ok: false, message: `El archivo generado no es un PDF (${blob.type}).` };
    }
    if (blob.size > MAX_PDF_BYTES) {
      return { ok: false, message: `El PDF pesa ${(blob.size / 1048576).toFixed(2)} MB y supera el máximo de 10 MB.` };
    }

    // 3. Snapshot en ruta estable (sin timestamp).
    const pdfPath = contratoPdfPath(numeroContrato, tipo);
    const { error: upErr } = await supabase.storage
      .from("contratos")
      .upload(pdfPath, blob, { contentType: "application/pdf", upsert: true });
    if (upErr) throw upErr;

    // 4. Registro de cola (INSERT: nunca resetea estados existentes).
    // `salida_inmediata` se sella aquí: es el indicador PERSISTENTE de "el cliente se lo
    // lleva ahora" que usará la edge function (sobrevive a refresh y reintentos).
    const first: any = rows[0] ?? {};
    const { data: envio, error: envErr } = await supabase
      .from("kommo_envios")
      .insert({
        numero_contrato: numeroContrato,
        tipo,
        alquiler_id: first.id ?? null,
        cliente_id: first.cliente_id ?? null,
        pdf_path: pdfPath,
        estado: "pendiente",
        respuesta: { salida_inmediata: extra?.salida_inmediata === true },
      } as never)
      .select("id")
      .single();

    if (envErr) {
      // Carrera: otro disparo insertó la fila primero → tratarla como existente.
      const { data: carrera } = await supabase
        .from("kommo_envios")
        .select("id, estado, pdf_path")
        .eq("numero_contrato", numeroContrato)
        .eq("tipo", tipo)
        .maybeSingle();
      if (!carrera) throw envErr;
      const c = carrera as any;
      if (c.estado === "enviado_kommo" || c.estado === "procesando") {
        return { ok: true, skipped: true, message: "El envío ya está en curso o completado.", envioId: c.id, pdfPath: c.pdf_path };
      }
      return await invocarEnvio(c.id, c.pdf_path);
    }

    // 5. Disparo (los errores quedan registrados en la cola para reintento).
    return await invocarEnvio((envio as any).id, pdfPath);
  } catch (e) {
    const message = e instanceof Error ? e.message : "Error desconocido";
    console.error("enviarContratoAKommo:", message);
    return { ok: false, message };
  }
}

/**
 * Disparo no bloqueante usado tras las firmas: nunca revierte la operación, pero avisa
 * al operador con un toast si el envío a Kommo quedó pendiente o en error.
 */
export function dispararEnvioKommo(
  numeroContrato: string,
  tipo: MomentoContrato,
  extra?: { notas_traslado?: string | null; salida_inmediata?: boolean },
): void {
  void enviarContratoAKommo(numeroContrato, tipo, extra).then((res) => {
    if (!res.ok) {
      toast.warning(
        `Contrato guardado correctamente, pero el envío a Kommo quedó pendiente: ${res.message ?? "error desconocido"}`,
        { duration: 8000 },
      );
    }
  });
}
