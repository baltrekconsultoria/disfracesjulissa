// Etiqueta de estado de un envío a Kommo. Nunca promete una ejecución automática
// (la interfaz no conoce el estado del cron) ni equipara "enviado" con WhatsApp entregado.
export const MAX_INTENTOS_ENVIO = 5;

export type TonoEnvio = "ok" | "info" | "warning" | "danger";
export interface EtiquetaEnvio { texto: string; tono: TonoEnvio }

export function etiquetaEnvio(e: { estado: string; reintentable: boolean; intentos: number }): EtiquetaEnvio {
  switch (e.estado) {
    case "enviado_kommo":
      return { texto: "Enviado a Kommo", tono: "ok" };
    case "procesando":
      return { texto: "Procesando…", tono: "info" };
    case "pendiente":
      return { texto: "En cola", tono: "info" };
    case "error":
      if (!e.reintentable) return { texto: "Requiere revisión", tono: "danger" };
      if ((e.intentos ?? 0) >= MAX_INTENTOS_ENVIO) return { texto: "Reintentos agotados", tono: "danger" };
      return { texto: "Habilitado para reintento", tono: "warning" };
    default:
      return { texto: "Pendiente", tono: "info" };
  }
}

/** Texto a mostrar bajo el estado: elimina promesas de reintento automático de mensajes guardados. */
export function mensajeEnvio(e: { estado: string; reintentable: boolean; mensaje_usuario?: string | null; ultimo_error?: string | null }): string | null {
  const raw = e.mensaje_usuario ?? e.ultimo_error ?? null;
  if (!raw) return null;
  const limpio = raw.replace(/;?\s*se reintentar[áa] autom[áa]ticamente\.?/gi, ".").replace(/\.\.+$/, ".").trim();
  if (e.estado === "error" && !e.reintentable && limpio !== raw) return `${limpio} Requiere revisión.`.replace(/\.\s*\./g, ".");
  return limpio;
}
