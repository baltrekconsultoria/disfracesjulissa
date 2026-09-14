/**
 * Endpoint público del PDF del contrato (capability URL).
 * Handler puro con dependencias inyectadas para poder testearse sin red.
 *
 * Reglas de seguridad:
 *  - solo se acepta un UUID (kommo_envios.id); no hay listados ni búsquedas;
 *  - nunca se devuelven datos del cliente, lead_id, ruta de storage ni errores internos;
 *  - el token no se registra completo en los logs.
 */
import { esUuid } from './contrato-whatsapp.ts';

export interface ContratoPublicoDeps {
  /** Devuelve el pdf_path del envío o null si no existe la fila. */
  buscarEnvio: (id: string) => Promise<{ pdf_path: string | null } | null>;
  /** Descarga el PDF del bucket privado. */
  descargarPdf: (path: string) => Promise<Uint8Array | null>;
}

/** Solo los primeros 8 caracteres del token llegan a los logs. */
export function tokenParaLog(token: string): string {
  return `${token.slice(0, 8)}…`;
}

export function tokenDeUrl(url: string): string | null {
  const { pathname, searchParams } = new URL(url);
  const q = searchParams.get('token');
  if (q) return q.trim();
  const partes = pathname.split('/').filter(Boolean);
  const last = partes[partes.length - 1];
  return last && last !== 'contrato-publico' ? last.trim() : null;
}

const NO_STORE = {
  'Cache-Control': 'private, no-store',
  'X-Robots-Tag': 'noindex, nofollow',
};

function plain(status: number, message: string, extra: Record<string, string> = {}): Response {
  return new Response(message, {
    status,
    headers: { 'Content-Type': 'text/plain; charset=utf-8', ...NO_STORE, ...extra },
  });
}

export async function handleContratoPublico(
  req: Request,
  deps: ContratoPublicoDeps,
  cors: Record<string, string> = {},
): Promise<Response> {
  const headersBase = { ...cors, ...NO_STORE };
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    return plain(405, 'Método no permitido.', cors);
  }

  const token = tokenDeUrl(req.url);
  if (!token || !esUuid(token)) return plain(404, 'Contrato no disponible.', cors);

  let fila: { pdf_path: string | null } | null = null;
  try {
    fila = await deps.buscarEnvio(token.toLowerCase());
  } catch {
    console.error(`[contrato-publico] fallo al consultar el envío ${tokenParaLog(token)}`);
    return plain(503, 'Contrato no disponible temporalmente.', cors);
  }

  if (!fila) {
    console.log(`[contrato-publico] token sin coincidencia ${tokenParaLog(token)}`);
    return plain(404, 'Contrato no disponible.', cors);
  }
  if (!fila.pdf_path) {
    console.log(`[contrato-publico] envío sin PDF ${tokenParaLog(token)}`);
    return plain(410, 'Contrato no disponible.', cors);
  }

  let bytes: Uint8Array | null = null;
  try {
    bytes = await deps.descargarPdf(fila.pdf_path);
  } catch {
    bytes = null;
  }
  if (!bytes || bytes.byteLength === 0) {
    console.error(`[contrato-publico] PDF ilegible para ${tokenParaLog(token)}`);
    return plain(410, 'Contrato no disponible.', cors);
  }

  const body = req.method === 'HEAD' ? null : (bytes as unknown as BodyInit);
  return new Response(body, {
    status: 200,
    headers: {
      ...headersBase,
      'Content-Type': 'application/pdf',
      'Content-Disposition': 'inline; filename="contrato.pdf"',
      'Content-Length': String(bytes.byteLength),
    },
  });
}
