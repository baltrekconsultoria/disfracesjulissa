import { supabase } from "@/integrations/supabase/client";
import { buildContratoBlobByNumero } from "@/components/alquileres/ContractPDF";

export type MomentoContrato = "ACEPTADO" | "RECIBI";

export interface EnvioKommoResult {
  ok: boolean;
  message?: string;
  envioId?: string;
  pdfPath?: string;
}

/** Ruta estable e idempotente del snapshot del contrato por momento. */
export function contratoPdfPath(numeroContrato: string, tipo: MomentoContrato): string {
  return `${numeroContrato}/${tipo}.pdf`;
}

/**
 * Disparo INICIAL de un momento del contrato: genera el snapshot PDF (una sola vez por
 * momento, ruta estable con upsert), registra el envío en `kommo_envios` y dispara la
 * edge function que lo adjunta al lead de Kommo.
 *
 * Los reintentos NO deben usar esta función: deben invocar el envío existente por
 * `envio_id` (ver `useReenviarKommo`), reutilizando el `pdf_path` ya registrado.
 *
 * Nunca lanza: cualquier fallo se devuelve como { ok: false } para no bloquear
 * el flujo de firma del cliente.
 */
export async function enviarContratoAKommo(
  numeroContrato: string,
  tipo: MomentoContrato,
  extra?: { notas_traslado?: string | null },
): Promise<EnvioKommoResult> {
  if (!numeroContrato) return { ok: false, message: "Contrato sin número." };

  try {
    // 1. Un solo PDF por momento, con el estado actual del contrato completo.
    const built = await buildContratoBlobByNumero(numeroContrato, extra);
    if (!built) return { ok: false, message: "No se pudo generar el PDF del contrato." };
    const { blob, rows } = built;

    // 2. Snapshot idempotente en el bucket privado (ruta estable, sin timestamp).
    const pdfPath = contratoPdfPath(numeroContrato, tipo);
    const { error: upErr } = await supabase.storage
      .from("contratos")
      .upload(pdfPath, blob, { contentType: "application/pdf", upsert: true });
    if (upErr) throw upErr;

    // 3. Cola de envíos (un registro por contrato + momento).
    const first: any = rows[0] ?? {};
    const { data: envio, error: envErr } = await supabase
      .from("kommo_envios")
      .upsert(
        {
          numero_contrato: numeroContrato,
          tipo,
          alquiler_id: first.id ?? null,
          cliente_id: first.cliente_id ?? null,
          pdf_path: pdfPath,
          estado: "pendiente",
          ultimo_error: null,
        } as never,
        { onConflict: "numero_contrato,tipo" },
      )
      .select("id")
      .single();
    if (envErr) throw envErr;

    // 4. Disparo (los errores quedan registrados en la cola para reintento).
    const { data, error } = await supabase.functions.invoke("kommo-send-contrato", {
      body: { envio_id: (envio as any).id },
    });
    if (error) return { ok: false, message: error.message, envioId: (envio as any).id, pdfPath };

    return {
      ok: Boolean((data as any)?.success),
      message: (data as any)?.resultados?.[0]?.message ?? (data as any)?.message,
      envioId: (envio as any).id,
      pdfPath,
    };
  } catch (e) {
    const message = e instanceof Error ? e.message : "Error desconocido";
    console.error("enviarContratoAKommo:", message);
    return { ok: false, message };
  }
}
