import { useEffect, useMemo, useState } from "react";
import { useParams } from "react-router-dom";
import { FileText, Download, AlertCircle, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";

/**
 * Página pública del contrato (capability URL): /contrato/:token
 * Fuera del guard de autenticación. No muestra datos del cliente ni permite
 * navegar al resto del sistema.
 */

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function esTokenValido(token?: string | null): boolean {
  return !!token && UUID_RE.test(token.trim());
}

export function urlContratoPublico(token: string): string {
  const base = import.meta.env.VITE_SUPABASE_URL ?? "";
  return `${base}/functions/v1/contrato-publico/${token.toLowerCase()}`;
}

type Estado = "cargando" | "ok" | "no-disponible";

export default function ContratoPublico() {
  const { token } = useParams<{ token: string }>();
  const [estado, setEstado] = useState<Estado>("cargando");
  const href = useMemo(() => (esTokenValido(token) ? urlContratoPublico(token!) : ""), [token]);

  useEffect(() => {
    let vivo = true;
    if (!esTokenValido(token)) {
      setEstado("no-disponible");
      return;
    }
    setEstado("cargando");
    fetch(href, { method: "HEAD" })
      .then((r) => {
        if (!vivo) return;
        setEstado(r.ok ? "ok" : "no-disponible");
      })
      .catch(() => vivo && setEstado("no-disponible"));
    return () => {
      vivo = false;
    };
  }, [token, href]);

  return (
    <main className="min-h-screen bg-background flex items-start sm:items-center justify-center px-4 py-10">
      <section className="w-full max-w-md rounded-xl border bg-card p-6 shadow-sm text-center space-y-5">
        <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-primary/10 text-primary">
          <FileText className="h-6 w-6" aria-hidden />
        </div>
        <h1 className="text-lg font-semibold text-foreground">Contrato de Disfraces Julissa</h1>

        {estado === "cargando" && (
          <p className="flex items-center justify-center gap-2 text-sm text-muted-foreground">
            <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> Cargando contrato…
          </p>
        )}

        {estado === "ok" && (
          <div className="space-y-3">
            <p className="text-sm text-muted-foreground">
              Tu contrato está listo. Puedes verlo o descargarlo en PDF.
            </p>
            <Button asChild className="w-full">
              <a href={href} target="_blank" rel="noopener noreferrer">
                <Download className="mr-2 h-4 w-4" aria-hidden /> Ver / Descargar contrato
              </a>
            </Button>
          </div>
        )}

        {estado === "no-disponible" && (
          <p className="flex items-center justify-center gap-2 text-sm text-muted-foreground">
            <AlertCircle className="h-4 w-4 text-destructive" aria-hidden /> Contrato no encontrado.
          </p>
        )}

        <p className="text-xs text-muted-foreground">
          Si tienes dudas, responde por WhatsApp al mismo número que te envió este enlace.
        </p>
      </section>
    </main>
  );
}
